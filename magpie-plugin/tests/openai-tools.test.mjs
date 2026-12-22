import { expect, test } from "bun:test"
import { handleChatCompletions } from "../src/openai.mjs"
import { SessionStore } from "../src/sessions.mjs"
import { bootstrapPrompt } from "../src/prompting.mjs"

const tools = [{ type: "function", function: { name: "read_file", description: "read", parameters: { type: "object", properties: { Path: { type: "string" } } } } }]

function fakeClient(chunks) {
  return { async *sendStream() { for (const text of chunks) yield { text, sessionName: "s1" } } }
}
const req = (stream) => new Request("http://x/v1/chat/completions", {
  method: "POST",
  body: JSON.stringify({ model: "gemini-enterprise/x", stream, tools, messages: [{ role: "user", content: "read /tmp/a" }] }),
})

test("non-stream: <tool_call> becomes tool_calls", async () => {
  const res = await handleChatCompletions(req(false), {
    client: fakeClient(['<tool_call>{"name":"read_file","arguments":{"Path":"/tmp/a"}}</tool_call>']),
    sessions: new SessionStore(),
  })
  const j = await res.json()
  expect(j.choices[0].finish_reason).toBe("tool_calls")
  expect(j.choices[0].message.tool_calls[0].function.name).toBe("read_file")
  expect(JSON.parse(j.choices[0].message.tool_calls[0].function.arguments).Path).toBe("/tmp/a")
})

test("stream: split <tool_call> emits delta.tool_calls", async () => {
  const res = await handleChatCompletions(req(true), {
    client: fakeClient(['<tool_call>{"name":"read_', 'file","arguments":{"Path":"/tmp/a"}}</tool_', "call>"]),
    sessions: new SessionStore(),
  })
  const t = await res.text()
  expect(t).toContain('"tool_calls"')
  expect(t).toContain('"finish_reason":"tool_calls"')
})

test("prompt does not advertise the server-intercepted sentinel", () => {
  expect(bootstrapPrompt([{ role: "user", content: "hi" }], tools)).not.toContain("@@HERMES_TOOL_CALL@@")
})

function seqClient(replies, seen = []) {
  let i = 0
  return { async *sendStream(_c, prompt) { seen.push(prompt); yield { text: replies[Math.min(i++, replies.length - 1)], sessionName: "s1" } } }
}
const good = '<tool_call>{"name":"read_file","arguments":{"Path":"/tmp/a"}}</tool_call>'

for (const stream of [false, true]) {
  test(`repair (${stream ? "stream" : "json"}): invalid JSON then valid call`, async () => {
    const seen = []
    const res = await handleChatCompletions(req(stream), { client: seqClient(['<tool_call>{"name":"read_file", oops</tool_call>', good], seen), sessions: new SessionStore() })
    const t = stream ? await res.text() : JSON.stringify(await res.json())
    expect(seen.length).toBe(2)
    expect(seen[1]).toContain("invalid")
    expect(t).toContain("tool_calls")
    expect(t).toContain("read_file")
  })
  test(`repair (${stream ? "stream" : "json"}): unknown tool then valid`, async () => {
    const res = await handleChatCompletions(req(stream), { client: seqClient(['<tool_call>{"name":"bogus","arguments":{}}</tool_call>', good]), sessions: new SessionStore() })
    const t = stream ? await res.text() : JSON.stringify(await res.json())
    expect(t).toContain("read_file")
    expect(t).not.toContain("bogus")
  })
  test(`repair (${stream ? "stream" : "json"}): empty reply retried once, then explicit error`, async () => {
    const seen = []
    const res = await handleChatCompletions(req(stream), { client: seqClient(["", ""], seen), sessions: new SessionStore() })
    const t = stream ? await res.text() : JSON.stringify(await res.json())
    expect(seen.length).toBe(2)
    expect(t).toContain("no valid tool call")
  })
}

test("prompt uses compact catalog: many tools keep names, only top ones get schemas, has example", () => {
  const many = Array.from({ length: 20 }, (_, i) => ({ type: "function", function: { name: `tool_${i}`, description: `does thing ${i}`, parameters: { type: "object", properties: { ZZ: { type: "string" } } } } }))
  const p = bootstrapPrompt([{ role: "user", content: "hi" }], many)
  for (let i = 0; i < 20; i++) expect(p).toContain(`tool_${i}`)
  expect(p.split('"ZZ"').length - 1).toBe(12)
  expect(p).toContain("Example")
})

test("huge system+history prompt is clipped under budget and keeps latest user text", () => {
  const big = "x".repeat(150000)
  const msgs = [
    { role: "system", content: big },
    { role: "user", content: big },
    { role: "assistant", content: big },
    { role: "user", content: "LATEST-QUESTION-MARKER" },
  ]
  const p = bootstrapPrompt(msgs, tools)
  expect(p.length).toBeLessThan(110000)
  expect(p).toContain("LATEST-QUESTION-MARKER")
})

test("final error includes the real reason and GE_DEBUG hint", async () => {
  const res = await handleChatCompletions(req(false), { client: seqClient(['<tool_call>{"name":"bogus","arguments":{}}</tool_call>']), sessions: new SessionStore() })
  const j = await res.json()
  expect(j.choices[0].message.content).toContain('Unknown tool "bogus"')
  expect(j.choices[0].message.content).toContain("GE_DEBUG")
})

for (const stream of [false, true]) {
  test(`header-only reply is the answer, not an empty reply (${stream ? "stream" : "json"})`, async () => {
    const seen = []
    const res = await handleChatCompletions(req(stream), { client: seqClient(["**Reading File**\nThe package name is foo-bar."], seen), sessions: new SessionStore() })
    const t = stream ? await res.text() : JSON.stringify(await res.json())
    expect(seen.length).toBe(1)
    expect(t).toContain("The package name is foo-bar.")
    expect(t).not.toContain("no valid tool call")
    expect(t).toMatch(stream ? /"content":"[^"]*foo-bar/ : /"content":"[^"]*foo-bar/)
  })
  test(`tool_call inside a thought header block is still executed (${stream ? "stream" : "json"})`, async () => {
    const res = await handleChatCompletions(req(stream), { client: seqClient(['**Reading File**\n<tool_call>{"name":"read_file","arguments":{"Path":"/tmp/a"}}</tool_call>']), sessions: new SessionStore() })
    const t = stream ? await res.text() : JSON.stringify(await res.json())
    expect(t).toContain("tool_calls")
    expect(t).toContain("/tmp/a")
    expect(t).not.toContain("no valid tool call")
  })
}
