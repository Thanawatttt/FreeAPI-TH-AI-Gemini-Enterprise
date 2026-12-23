import { expect, test } from 'bun:test'
import { handleChatCompletions } from '../src/openai.mjs'
import { SessionStore } from '../src/sessions.mjs'
import { DiscoveryEngineClient } from '../src/discovery-engine.mjs'

test('refusal is not retried with a changed prompt', async () => {
  let calls = 0
  const client = { async *sendStream() { calls++; yield { text: "I cannot assist with that request.", sessionName: 's' } } }
  const request = new Request('http://example.test/v1/chat/completions', { method: 'POST', body: JSON.stringify({ messages: [{ role: 'user', content: 'test' }] }) })
  const response = await handleChatCompletions(request, { client, sessions: new SessionStore() })
  await response.text()
  expect(calls).toBe(1)
})

test('access denied does not trigger credential refresh', async () => {
  let refreshes = 0
  const client = new DiscoveryEngineClient({
    auth: { cookies: { SID: 'synthetic' } },
    fetchImpl: async () => new Response('Forbidden', { status: 403 }),
    refreshAuth: async () => { refreshes++; return null },
  })
  await expect(client.getJwt()).rejects.toThrow()
  expect(refreshes).toBe(0)
})

test('stream errors are framed as errors rather than assistant content', async () => {
  const client = { async *sendStream() { throw new Error('upstream unavailable') } }
  const request = new Request('http://example.test/v1/chat/completions', { method: 'POST', body: JSON.stringify({ stream: true, messages: [{ role: 'user', content: 'test' }] }) })
  const response = await handleChatCompletions(request, { client, sessions: new SessionStore(), maxRetries: 0 })
  const output = await response.text()
  expect(output).toContain('"error":')
  expect(output).not.toContain('"content":')
})
