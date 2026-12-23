import { expect, test } from "bun:test"
import { handleChatCompletions } from "../src/openai.mjs"
import { SessionStore } from "../src/sessions.mjs"

function request(messages, stream = false) {
  return new Request("http://example.test/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", "x-session-id": "stability" },
    body: JSON.stringify({ model: "gemini-3.8-flash", messages, stream }),
  })
}

test("truncated streaming response frames an error, invalidates the session, and never replays partial output", async () => {
  const sessions = new SessionStore()
  const messages = [
    { role: "user", content: "first turn" },
    { role: "assistant", content: "first answer" },
    { role: "user", content: "second turn" },
  ]
  const sessionKey = sessions.deriveKey(messages, "stability")
  sessions.complete(sessionKey, {
    conversationId: "collections/c/sessions/expired",
    model: "gemini-3.8-flash",
    requestMessages: messages.slice(0, 1),
    responseMessage: { role: "assistant", content: "first answer" },
  })
  let attempts = 0
  const client = { async *sendStream(id) {
    attempts++
    expect(id).toBe("collections/c/sessions/expired")
    yield { text: "partial answer", sessionName: "collections/c/sessions/expired" }
    throw Object.assign(new Error("Truncated JSON stream"), { status: 502 })
  } }
  const response = await handleChatCompletions(request(messages, true), {
    client, sessions, maxRetries: 3, heartbeatMs: 0,
  })
  const body = await response.text()
  expect(response.status).toBe(200)
  expect(attempts).toBe(1)
  expect(body).toContain('"content":"partial answer"')
  expect(body).toContain('"type":"upstream_error"')
  expect(body).toContain("Truncated JSON stream")
  expect(body).not.toContain("recovered")
  expect(body).toContain("data: [DONE]")
  expect(sessions.prepare(sessionKey, messages, "gemini-3.8-flash").conversationId).toBeNull()
})

test("account switch during session creation cannot combine account A session with account B JWT", async () => {
  const secret = Buffer.from("secret").toString("base64url")
  let releaseA
  const gateA = new Promise((resolve) => { releaseA = resolve })
  const streamRequests = []
  const jwtKid = (authorization) => Buffer.from(authorization.slice("Bearer ".length).split(".")[0], "base64url").toString("utf8")
  const fetchImpl = async (url, init = {}) => {
    const target = String(url)
    if (target.includes("/auth/getoxsrf")) {
      const cookie = init.headers?.Cookie || ""
      if (cookie.includes("SID=account-a")) await gateA
      const keyId = cookie.includes("SID=account-a") ? "kid-A" : "kid-B"
      return new Response(`)]}'\n${JSON.stringify({ xsrfToken: secret, keyId })}`)
    }
    if (target.includes("/widgetCreateSession")) {
      return Response.json({ session: { name: `collections/c/sessions/${jwtKid(init.headers.Authorization)}` } })
    }
    if (target.includes("/widgetStreamAssist")) {
      const session = JSON.parse(init.body).streamAssistRequest.session
      streamRequests.push({ session, kid: jwtKid(init.headers.Authorization) })
      return new Response(new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode("[]")); controller.close() } }))
    }
    return new Response("not found", { status: 404 })
  }
  const { DiscoveryEngineClient } = await import("../src/discovery-engine.mjs")
  const client = new DiscoveryEngineClient({ auth: { cookies: { SID: "account-a" }, csesidx: "1", tenant_id: "t" }, fetchImpl })
  const requestA = (async () => {
    for await (const _ of client.sendStream("", "account A")) {}
  })()
  await Bun.sleep(5)
  client.updateAuth({ cookies: { SID: "account-b" }, csesidx: "1", tenant_id: "t" })
  releaseA()
  await expect(requestA).rejects.toThrow(/Auth changed/i)
  expect(streamRequests).toHaveLength(0)
})

for (const status of [400, 404]) {
  test(`expired stored session ${status} retries once with a fresh bootstrap prompt`, async () => {
    const ids = []
    const prompts = []
    const client = {
      async *sendStream(id, prompt) {
        ids.push(id)
        prompts.push(prompt)
        if (ids.length === 2) throw Object.assign(new Error(`expired ${status}`), { status })
        yield { text: ids.length === 1 ? "first" : "recovered", sessionName: `collections/test/sessions/${ids.length}` }
      },
    }
    const sessions = new SessionStore()
    const firstMessages = [{ role: "user", content: "first turn" }]
    const nextMessages = [...firstMessages, { role: "assistant", content: "first" }, { role: "user", content: "second turn" }]
    const first = await handleChatCompletions(request(firstMessages), { client, sessions, maxRetries: 0 })
    expect((await first.json()).choices[0].message.content).toBe("first")

    const recovered = await handleChatCompletions(request(nextMessages), { client, sessions, maxRetries: 0 })
    expect(recovered.status).toBe(200)
    expect((await recovered.json()).choices[0].message.content).toBe("recovered")
    expect(ids).toEqual(["", "collections/test/sessions/1", ""])
    expect(prompts[2]).toContain("second turn")
  })
}


test("429 and 503 honor Retry-After, while delays above 60 seconds fail immediately", async () => {
  for (const status of [429, 503]) {
    let attempts = 0
    const started = performance.now()
    const client = { async *sendStream() {
      attempts++
      if (attempts === 1) throw Object.assign(new Error("retry"), { status, retryAfterMs: 30 })
      yield { text: "recovered", sessionName: "collections/test/sessions/1" }
    } }
    const response = await handleChatCompletions(request([{ role: "user", content: "retry" }]), {
      client, sessions: new SessionStore(), retryDelayMs: 5, maxRetries: 1,
    })
    expect(response.ok).toBe(true)
    expect(attempts).toBe(2)
    expect(performance.now() - started).toBeGreaterThanOrEqual(25)
  }
  let cappedAttempts = 0
  const started = performance.now()
  const response = await handleChatCompletions(request([{ role: "user", content: "cap" }]), {
    client: { async *sendStream() {
      cappedAttempts++
      throw Object.assign(new Error("too long"), { status: 429, retryAfterMs: 60001 })
    } },
    sessions: new SessionStore(), retryDelayMs: 5, maxRetries: 2,
  })
  expect(response.status).toBe(429)
  expect(cappedAttempts).toBe(1)
  expect(performance.now() - started).toBeLessThan(100)
})

test("same-session requests serialize and canceled queued work does not run", async () => {
  const { SessionQueue } = await import("../src/queue.mjs")
  const queue = new SessionQueue()
  const events = []
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const first = queue.run("same", async () => { events.push("start"); await gate; events.push("end") })
  const controller = new AbortController()
  const canceled = queue.run("same", async () => events.push("canceled ran"), controller.signal)
  const third = queue.run("same", async () => events.push("third"))
  controller.abort(new Error("canceled"))
  await expect(canceled).rejects.toThrow("canceled")
  expect(events).toEqual(["start"])
  release()
  await Promise.all([first, third])
  expect(events).toEqual(["start", "end", "third"])
})

test("ten-turn reuse stays stable and invalid tool output is repaired", async () => {
  const tool = { type: "function", function: { name: "read_file", description: "Read a file", parameters: { type: "object", properties: { path: { type: "string" } } } } }
  const ids = []
  let calls = 0
  const client = { async *sendStream(id) {
    ids.push(id)
    calls++
    if (calls === 6) yield { text: '<tool_call>{"name":"unknown","arguments":{}}</tool_call>', sessionName: "collections/c/sessions/shared" }
    else if (calls === 7) yield { text: '<tool_call>{"name":"read_file","arguments":{"path":"/tmp/a"}}</tool_call>', sessionName: "collections/c/sessions/shared" }
    else yield { text: `reply-${calls}`, sessionName: "collections/c/sessions/shared" }
  } }
  const sessions = new SessionStore()
  const history = []
  for (let turn = 1; turn <= 10; turn++) {
    history.push({ role: "user", content: `question-${turn}` })
    const response = await handleChatCompletions(new Request("http://example.test/v1/chat/completions", {
      method: "POST", headers: { "x-session-id": "ten-turns" },
      body: JSON.stringify({ model: "gemini-3.8-flash", messages: [...history], tools: [tool] }),
    }), { client, sessions, maxRetries: 0 })
    const result = await response.json()
    expect(response.ok).toBe(true)
    if (turn === 6) {
      expect(result.choices[0].message.tool_calls[0].function.name).toBe("read_file")
      history.push(result.choices[0].message)
      history.push({ role: "tool", tool_call_id: result.choices[0].message.tool_calls[0].id, name: "read_file", content: "ok" })
    } else {
      history.push(result.choices[0].message)
    }
  }
  expect(ids[0]).toBe("")
  expect(ids.slice(1).every((id) => id === "collections/c/sessions/shared")).toBe(true)
  expect(calls).toBe(11)
})
