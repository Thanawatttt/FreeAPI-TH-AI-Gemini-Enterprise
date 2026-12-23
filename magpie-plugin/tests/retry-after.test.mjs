import { expect, test } from 'bun:test'
import { handleChatCompletions } from '../src/openai.mjs'
import { SessionStore } from '../src/sessions.mjs'

test('retry waits for the upstream retry delay', async () => {
  let attempts = 0
  const start = performance.now()
  const client = { async *sendStream() {
    if (++attempts === 1) throw Object.assign(new Error('rate limited'), { status: 429, retryAfterMs: 35 })
    yield { text: 'OK', sessionName: 's' }
  } }
  const request = new Request('http://example.test/v1/chat/completions', { method: 'POST', body: JSON.stringify({ messages: [{ role: 'user', content: 'test' }] }) })
  const response = await handleChatCompletions(request, { client, sessions: new SessionStore(), retryDelayMs: 0, maxRetries: 1 })
  expect(response.ok).toBe(true)
  expect(attempts).toBe(2)
  expect(performance.now() - start).toBeGreaterThanOrEqual(30)
})
