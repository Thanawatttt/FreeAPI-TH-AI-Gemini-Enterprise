import { expect, test } from "bun:test"
import { GeminiEnterprisePlugin } from "../index.mjs"
import { DiscoveryEngineClient } from "../src/discovery-engine.mjs"
import { handleChatCompletions } from "../src/openai.mjs"
import { SessionStore } from "../src/sessions.mjs"

test("provider model listing works before a client is created", async () => {
  const plugin = await GeminiEnterprisePlugin({})
  expect(Object.keys(await plugin.provider.models()).length).toBeGreaterThan(0)
})

for (const stream of [false, true]) {
  test(`required tool choice retries a plain answer (${stream ? "stream" : "json"})`, async () => {
    let attempts = 0
    const client = { async *sendStream() {
      yield { text: ++attempts === 1 ? 'plain answer' : '<tool_call>{"name":"demo","arguments":{}}</tool_call>', sessionName: 's' }
    } }
    const request = new Request("http://example.test/v1/chat/completions", {
      method: "POST", body: JSON.stringify({ stream, tool_choice: 'required', tools: [{ type: 'function', function: { name: 'demo' } }], messages: [{ role: 'user', content: 'hello' }] }),
    })
    const response = await handleChatCompletions(request, { client, sessions: new SessionStore() })
    const output = await response.text()
    expect(attempts).toBe(2)
    expect(output).toContain('"finish_reason":"tool_calls"')
  })
  test(`missing required tool arguments never execute (${stream ? "stream" : "json"})`, async () => {
    const request = new Request("http://example.test/v1/chat/completions", {
      method: "POST", body: JSON.stringify({ stream, tools: [{ type: 'function', function: { name: 'demo', parameters: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] } } }], messages: [{ role: 'user', content: 'hello' }] }),
    })
    const client = { async *sendStream() { yield { text: '<tool_call>{"name":"demo","arguments":{}}</tool_call>', sessionName: 's' } } }
    const response = await handleChatCompletions(request, { client, sessions: new SessionStore() })
    expect(await response.text()).not.toContain('"tool_calls":[')
  })
  test(`tool_choice none prevents calls (${stream ? "stream" : "json"})`, async () => {
    const request = new Request("http://example.test/v1/chat/completions", {
      method: "POST", body: JSON.stringify({ stream, tool_choice: 'none', tools: [{ type: 'function', function: { name: 'demo' } }], messages: [{ role: 'user', content: 'hello' }] }),
    })
    const client = { async *sendStream() { yield { text: '<tool_call>{"name":"demo","arguments":{}}</tool_call>', sessionName: 's' } } }
    const response = await handleChatCompletions(request, { client, sessions: new SessionStore() })
    expect(await response.text()).not.toContain('"tool_calls":[')
  })
  test(`undeclared tool call is never emitted (${stream ? "stream" : "json"})`, async () => {
    const request = new Request("http://example.test/v1/chat/completions", {
      method: "POST", body: JSON.stringify({ stream, messages: [{ role: "user", content: "hello" }] }),
    })
    const client = { async *sendStream() { yield { text: '<tool_call>{"name":"demo","arguments":{}}</tool_call>', sessionName: "s" } } }
    const response = await handleChatCompletions(request, { client, sessions: new SessionStore() })
    const output = await response.text()
    expect(output).not.toContain('"tool_calls":[')
    expect(output).not.toContain('"finish_reason":"tool_calls"')
  })
}

test("equivalent credentials preserve caches; changed credentials invalidate them", () => {
  const auth = { cookies: { one: "a", two: "b" }, tenant_id: "tenant", csesidx: "session" }
  const client = new DiscoveryEngineClient({ auth })
  const jwt = { token: "synthetic", expMs: Date.now() + 60000 }
  const models = { models: [], expMs: Date.now() + 60000 }
  client._cachedJwt = jwt
  client._cachedModels = models
  client.updateAuth({ ...auth, cookies: { two: "b", one: "a" } })
  expect(client._cachedJwt).toBe(jwt)
  expect(client._cachedModels).toBe(models)
  client.updateAuth({ ...auth, cookies: { ...auth.cookies, one: "changed" } })
  expect(client._cachedJwt).toBeNull()
  expect(client._cachedModels).toBeNull()
})
