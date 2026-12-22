import { describe, expect, test } from "bun:test"
import { resolveModel } from "../src/models.mjs"
import { handleChatCompletions } from "../src/openai.mjs"
import { bootstrapPrompt, deltaPrompt, pruneToolContent } from "../src/prompting.mjs"
import { SessionStore } from "../src/sessions.mjs"

describe("models, prompting, sessions, and openai handler", () => {
  test("resolves prefixed model IDs and falls back to default", () => {
    expect(resolveModel("gemini-enterprise/gemini-4-argon").id).toBe("gemini-4-argon")
    expect(resolveModel("freeapi/gemini-3.5-flash").id).toBe("gemini-3.5-flash")
    expect(resolveModel("unknown-model").id).toBe("gemini-3.8-flash")
  })

  test("prunes oversized and historical tool outputs", () => {
    const big = "x".repeat(25000)
    expect(pruneToolContent(big, true)).toContain("large tool output truncated")
    const hist = "y".repeat(500)
    expect(pruneToolContent(hist, false)).toContain("tool output truncated")
  })

  test("builds bootstrap and delta prompts with tool guide", () => {
    const tools = [
      {
        type: "function",
        function: {
          name: "list_files",
          description: "List files in a directory",
          parameters: { type: "object", properties: { path: { type: "string" } } },
        },
      },
    ]
    const msgs = [
      { role: "system", content: "Be concise." },
      { role: "user", content: "List files" },
    ]
    expect(bootstrapPrompt(msgs, tools)).toContain("list_files")
    expect(deltaPrompt([{ role: "user", content: "Next" }], tools)).toContain(
      "Continue the agent conversation"
    )
  })

  test("SessionStore reuses session on matching prefix and resets on model switch", () => {
    const store = new SessionStore({ maxSessions: 10 })
    const m1 = [{ role: "user", content: "Hi" }]
    const key = store.deriveKey(m1)
    expect(store.prepare(key, m1, "gemini-3.8-flash").isBootstrap).toBe(true)

    const resp = { role: "assistant", content: "Hello!" }
    store.complete(key, {
      conversationId: "collections/s1",
      model: "gemini-3.8-flash",
      requestMessages: m1,
      responseMessage: resp,
    })

    const m2 = [...m1, resp, { role: "user", content: "Follow up" }]
    const p2 = store.prepare(key, m2, "gemini-3.8-flash")
    expect(p2.isBootstrap).toBe(false)
    expect(p2.conversationId).toBe("collections/s1")
    expect(p2.tailMessages).toEqual([{ role: "user", content: "Follow up" }])

    const pSwitch = store.prepare(key, m2, "gemini-4-argon")
    expect(pSwitch.isBootstrap).toBe(true)
  })

  test("handleChatCompletions streams OpenAI SSE format", async () => {
    const mockClient = {
      async *sendStream() {
        yield { text: "<thought>thinking</thought>Answer ", sessionName: "collections/s9" }
        yield { text: "complete.", sessionName: "collections/s9" }
      },
    }
    const sessions = new SessionStore()
    const req = new Request("https://gemini-enterprise.local/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gemini-3.8-flash",
        stream: true,
        messages: [{ role: "user", content: "Ping" }],
      }),
    })
    const res = await handleChatCompletions(req, { client: mockClient, sessions })
    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toContain("text/event-stream")
    const body = await res.text()
    expect(body).toContain('"reasoning_content":"thinking"')
    expect(body).toContain("Answer ")
    expect(body).toContain("complete.")
    expect(body).toContain("data: [DONE]")
  })
})
