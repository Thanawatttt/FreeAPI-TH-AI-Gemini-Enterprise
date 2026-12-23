import { describe, expect, test } from "bun:test"
import {
  b64uDecode,
  b64uEncode,
  DiscoveryEngineClient,
  parseJsonStream,
  signHs256Jwt,
} from "../src/discovery-engine.mjs"

function makeStream(chunks) {
  const enc = new TextEncoder()
  return new ReadableStream({
    start(controller) {
      for (const c of chunks) controller.enqueue(enc.encode(c))
      controller.close()
    },
  })
}

describe("discovery-engine", () => {
  test("base64url round-trip", () => {
    const bytes = new Uint8Array([0, 1, 2, 253, 254, 255])
    const encoded = b64uEncode(bytes)
    expect(encoded).not.toContain("=")
    expect(Array.from(b64uDecode(encoded))).toEqual(Array.from(bytes))
  })

  test("signs valid HS256 JWT with Web Crypto", async () => {
    const secret = b64uEncode(new TextEncoder().encode("super-secret-key"))
    const jwt = await signHs256Jwt(secret, "kid-1", "12345", 1700000000)
    const parts = jwt.split(".")
    expect(parts.length).toBe(3)
    const header = JSON.parse(new TextDecoder().decode(b64uDecode(parts[0])))
    const payload = JSON.parse(new TextDecoder().decode(b64uDecode(parts[1])))
    expect(header).toEqual({ alg: "HS256", typ: "JWT", kid: "kid-1" })
    expect(payload.sub).toBe("csesidx/12345")
    expect(payload.exp - payload.iat).toBe(300)
  })

  test("parseJsonStream handles split JSON array chunks", async () => {
    const stream = makeStream([
      '[{"streamAssistResponse":{"a":1}}',
      ',\n{"streamAssistResponse":{"text":"hello } world"}}',
      "]",
    ])
    const items = []
    for await (const obj of parseJsonStream(stream)) {
      items.push(obj)
    }
    expect(items).toEqual([
      { streamAssistResponse: { a: 1 } },
      { streamAssistResponse: { text: "hello } world" } },
    ])
  })

  test("DiscoveryEngineClient runs auth -> createSession -> stream", async () => {
    const secret = b64uEncode(new TextEncoder().encode("test-hmac-key"))
    const mockFetch = async (url) => {
      const s = String(url)
      if (s.includes("/auth/getoxsrf")) {
        return new Response(`)]}'\n${JSON.stringify({ xsrfToken: secret, keyId: "k1" })}`, {
          status: 200,
        })
      }
      if (s.includes("/widgetCreateSession")) {
        return Response.json({
          session: { name: "collections/default_collection/engines/e/sessions/s1" },
        })
      }
      if (s.includes("/widgetStreamAssist")) {
        return new Response(
          makeStream([
            JSON.stringify([
              {
                streamAssistResponse: {
                  answer: {
                    replies: [{ groundedContent: { content: { text: "Hello " } } }],
                  },
                },
              },
              {
                streamAssistResponse: {
                  answer: {
                    replies: [{ groundedContent: { content: { text: "Magpie!" } } }],
                  },
                },
              },
            ]),
          ]),
          { status: 200 }
        )
      }
      return new Response("not found", { status: 404 })
    }

    const client = new DiscoveryEngineClient({
      auth: { cookies: { "__Secure-C_SES": "x" }, csesidx: "1", tenant_id: "t" },
      fetchImpl: mockFetch,
    })

    const texts = []
    let seenSession = ""
    for await (const chunk of client.sendStream("", "hi")) {
      texts.push(chunk.text)
      seenSession = chunk.sessionName
    }
    expect(texts.join("")).toBe("Hello Magpie!")
    expect(seenSession).toBe("collections/default_collection/engines/e/sessions/s1")
  })

  test("serverTools:false omits Google-side toolsSpec", async () => {
    const secret = b64uEncode(new TextEncoder().encode("k"))
    let body = null
    const mockFetch = async (url, init) => {
      const u = String(url)
      if (u.includes("/auth/getoxsrf")) return new Response(`)]}'\n${JSON.stringify({ xsrfToken: secret, keyId: "k1" })}`)
      if (u.includes("/widgetCreateSession")) return Response.json({ session: { name: "collections/default_collection/engines/e/sessions/s1" } })
      body = JSON.parse(init.body)
      return new Response(makeStream(["[]"]), { status: 200 })
    }
    const client = new DiscoveryEngineClient({ auth: { cookies: { "__Secure-C_SES": "x" }, csesidx: "1", tenant_id: "t" }, fetchImpl: mockFetch })
    for await (const _ of client.sendStream("", "hi", { serverTools: false })) {}
    expect(body.streamAssistRequest.toolsSpec).toBeUndefined()
    for await (const _ of client.sendStream("", "hi")) {}
    expect(body.streamAssistRequest.toolsSpec.toolRegistry).toBe("default_tool_registry")
  })

  test("prewarm() drops a session created under an account that switched mid-flight", async () => {
    const secret = b64uEncode(new TextEncoder().encode("k"))
    let releaseCreate
    const createGate = new Promise((resolve) => { releaseCreate = resolve })
    let sessionCalls = 0
    const sessionsUsed = []
    const mockFetch = async (url, init) => {
      const u = String(url)
      if (u.includes("/auth/getoxsrf")) return new Response(`)]}'\n${JSON.stringify({ xsrfToken: secret, keyId: "k1" })}`)
      if (u.includes("/widgetCreateSession")) {
        sessionCalls++
        const thisCall = sessionCalls
        if (thisCall === 1) await createGate
        return Response.json({ session: { name: `collections/c/engines/e/sessions/s-${thisCall}` } })
      }
      if (u.includes("/widgetStreamAssist")) {
        sessionsUsed.push(JSON.parse(init.body).streamAssistRequest.session)
        return new Response(makeStream([JSON.stringify([{ streamAssistResponse: { answer: { replies: [{ groundedContent: { content: { text: "ok" } } }] } } }])]), { status: 200 })
      }
      return new Response("not found", { status: 404 })
    }
    const client = new DiscoveryEngineClient({ auth: { cookies: { "__Secure-C_SES": "account-a" }, csesidx: "1", tenant_id: "t" }, fetchImpl: mockFetch })
    const warming = client.prewarm()
    await Bun.sleep(5)
    client.updateAuth({ cookies: { "__Secure-C_SES": "account-b" }, csesidx: "1", tenant_id: "t" })
    releaseCreate()
    await warming
    expect(client._warmSessions).toHaveLength(0)
    for await (const _ of client.sendStream("", "hi")) {}
    expect(sessionsUsed).toEqual(["collections/c/engines/e/sessions/s-2"])
  })

  test("prewarm() warms JWT and speculative session so first sendStream hits widgetStreamAssist directly", async () => {
    const secret = b64uEncode(new TextEncoder().encode("k"))
    let xsrfCalls = 0
    let sessionCalls = 0
    let streamCalls = 0
    const mockFetch = async (url) => {
      const u = String(url)
      if (u.includes("/auth/getoxsrf")) {
        xsrfCalls++
        return new Response(`)]}'\n${JSON.stringify({ xsrfToken: secret, keyId: "k1" })}`)
      }
      if (u.includes("/widgetCreateSession")) {
        sessionCalls++
        return Response.json({ session: { name: `collections/default_collection/engines/e/sessions/warm-${sessionCalls}` } })
      }
      if (u.includes("/widgetStreamAssist")) {
        streamCalls++
        return new Response(makeStream([JSON.stringify([{ streamAssistResponse: { answer: { replies: [{ groundedContent: { content: { text: "fast" } } }] } } }])]), { status: 200 })
      }
      return new Response("not found", { status: 404 })
    }
    const client = new DiscoveryEngineClient({
      auth: { cookies: { "__Secure-C_SES": "x" }, csesidx: "1", tenant_id: "t" },
      fetchImpl: mockFetch,
    })
    await client.prewarm()
    expect(xsrfCalls).toBe(1)
    expect(sessionCalls).toBe(1)

    const xsrfBefore = xsrfCalls
    const sessionBefore = sessionCalls
    const out = []
    for await (const chunk of client.sendStream("", "hi")) out.push(chunk.text)
    expect(out.join("")).toBe("fast")
    expect(streamCalls).toBe(1)
    expect(xsrfCalls).toBe(xsrfBefore)
    expect(sessionCalls).toBe(sessionBefore)
  })

  test("sendStream retries with refreshed auth after 401 without throwing Auth changed mid-request", async () => {
    let streamAttempt = 0
    const mockFetch = async (url, init) => {
      const s = String(url)
      if (s.includes("/auth/getoxsrf")) {
        return new Response(JSON.stringify({ xsrfToken: "c2VjcmV0", keyId: "k1" }), { status: 200 })
      }
      if (s.includes("widgetCreateSession")) {
        return new Response(JSON.stringify({ session: { name: "collections/c/sessions/s-new" } }), { status: 200 })
      }
      if (s.includes("widgetStreamAssist")) {
        streamAttempt++
        if (streamAttempt === 1) {
          return new Response("unauthorized", { status: 401 })
        }
        return new Response(
          JSON.stringify([{ streamAssistResponse: { answer: { replies: [{ groundedContent: { content: { text: "recovered" } } }] } } }]),
          { status: 200 }
        )
      }
      return new Response("not found", { status: 404 })
    }
    const client = new DiscoveryEngineClient({
      auth: { cookies: { "__Secure-C_SES": "old" }, csesidx: "1", tenant_id: "t" },
      refreshAuth: async () => ({ cookies: { "__Secure-C_SES": "fresh" }, csesidx: "1", tenant_id: "t" }),
      fetchImpl: mockFetch,
    })
    const out = []
    for await (const chunk of client.sendStream("", "hi")) out.push(chunk.text)
    expect(out.join("")).toBe("recovered")
    expect(streamAttempt).toBe(2)
  })

  test("createConversation retries with refreshed auth after 401", async () => {
    let sessionAttempt = 0
    const mockFetch = async (url) => {
      const s = String(url)
      if (s.includes("/auth/getoxsrf")) {
        return new Response(JSON.stringify({ xsrfToken: "c2VjcmV0", keyId: "k1" }), { status: 200 })
      }
      if (s.includes("widgetCreateSession")) {
        sessionAttempt++
        if (sessionAttempt === 1) return new Response("unauthorized", { status: 401 })
        return new Response(JSON.stringify({ session: { name: "collections/c/sessions/s2" } }), { status: 200 })
      }
      return new Response("not found", { status: 404 })
    }
    const client = new DiscoveryEngineClient({
      auth: { cookies: { "__Secure-C_SES": "old" }, csesidx: "1", tenant_id: "t" },
      refreshAuth: async () => ({ cookies: { "__Secure-C_SES": "fresh" }, csesidx: "1", tenant_id: "t" }),
      fetchImpl: mockFetch,
    })
    const sessionName = await client.createConversation()
    expect(sessionName).toBe("collections/c/sessions/s2")
    expect(sessionAttempt).toBe(2)
  })

  test("getJwt caches JWT after 401 refresh", async () => {
    let xsrfAttempt = 0
    const mockFetch = async (url) => {
      const s = String(url)
      if (s.includes("/auth/getoxsrf")) {
        xsrfAttempt++
        if (xsrfAttempt === 1) return new Response("unauthorized", { status: 401 })
        return new Response(JSON.stringify({ xsrfToken: "c2VjcmV0", keyId: "k1" }), { status: 200 })
      }
      return new Response("not found", { status: 404 })
    }
    const client = new DiscoveryEngineClient({
      auth: { cookies: { "__Secure-C_SES": "old" }, csesidx: "1", tenant_id: "t" },
      refreshAuth: async () => ({ cookies: { "__Secure-C_SES": "fresh" }, csesidx: "1", tenant_id: "t" }),
      fetchImpl: mockFetch,
    })
    const jwt1 = await client.getJwt()
    const jwt2 = await client.getJwt()
    expect(jwt1).toBe(jwt2)
    expect(xsrfAttempt).toBe(2)
  })
})
