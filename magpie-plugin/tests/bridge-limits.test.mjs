import { expect, test } from "bun:test"
import { handleChatCompletions } from "../src/openai.mjs"
import { SessionStore } from "../src/sessions.mjs"
import { bootstrapPrompt } from "../src/prompting.mjs"

const tools = [{ type: "function", function: { name: "read_file", description: "read", parameters: { type: "object", properties: { Path: { type: "string" } } } } }]
const mkReq = (stream, content = "hi", user) => new Request("http://x/v1/chat/completions", {
  method: "POST", body: JSON.stringify({ model: "gemini-enterprise/x", stream, tools, user, messages: [{ role: "user", content }] }),
})
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

test("requests on the same session are serialized (no overlap)", async () => {
  let active = 0, maxActive = 0
  const client = { async *sendStream() { active++; maxActive = Math.max(maxActive, active); await sleep(30); yield { text: "ok", sessionName: "s" }; active-- } }
  const sessions = new SessionStore()
  await Promise.all([1, 2, 3].map(() => handleChatCompletions(mkReq(false, "same", "sess-1"), { client, sessions }).then((r) => r.json())))
  expect(maxActive).toBe(1)
})

test("stream sends keepalive comments while waiting for first token", async () => {
  const client = { async *sendStream() { await sleep(80); yield { text: "done", sessionName: "s" } } }
  const res = await handleChatCompletions(mkReq(true), { client, sessions: new SessionStore(), heartbeatMs: 10 })
  const t = await res.text()
  expect(t).toContain(": keepalive")
  expect(t).toContain("done")
})

test("retries on upstream 429 then succeeds", async () => {
  let calls = 0
  const client = { async *sendStream() { calls++; if (calls === 1) { const e = new Error("rate limited"); e.status = 429; throw e } yield { text: "fine", sessionName: "s" } } }
  const res = await handleChatCompletions(mkReq(false), { client, sessions: new SessionStore(), retryDelayMs: 1 })
  const j = await res.json()
  expect(calls).toBe(2)
  expect(j.choices[0].message.content).toContain("fine")
})

test("gives up after retries and returns the upstream status", async () => {
  const client = { async *sendStream() { const e = new Error("down"); e.status = 503; throw e } }
  const res = await handleChatCompletions(mkReq(false), { client, sessions: new SessionStore(), retryDelayMs: 1 })
  expect(res.status).toBe(503)
})

test("usage is estimated (non-zero) for json and stream", async () => {
  const client = { async *sendStream() { yield { text: "hello world answer", sessionName: "s" } } }
  const j = await (await handleChatCompletions(mkReq(false, "x".repeat(700)), { client, sessions: new SessionStore() })).json()
  expect(j.usage.prompt_tokens).toBeGreaterThan(100)
  expect(j.usage.completion_tokens).toBeGreaterThan(0)
  expect(j.usage.total_tokens).toBe(j.usage.prompt_tokens + j.usage.completion_tokens)
  const t = await (await handleChatCompletions(mkReq(true, "x".repeat(700)), { client, sessions: new SessionStore() })).text()
  expect(t).toMatch(/"usage":\{"prompt_tokens":[1-9]/)
})

test("prompt tells the model to batch independent tool calls in one reply", () => {
  const p = bootstrapPrompt([{ role: "user", content: "hi" }], tools)
  expect(p).toContain("independent")
  expect(p.toLowerCase()).toContain("same reply")
})

test("prompt budget raised from probe data but still bounded", () => {
  const big = "x".repeat(150000)
  const p = bootstrapPrompt([{ role: "system", content: big }, { role: "user", content: big }, { role: "assistant", content: big }, { role: "user", content: "LATEST" }], tools)
  expect(p.length).toBeGreaterThan(90000)
  expect(p.length).toBeLessThan(150000)
  expect(p).toContain("LATEST")
})
