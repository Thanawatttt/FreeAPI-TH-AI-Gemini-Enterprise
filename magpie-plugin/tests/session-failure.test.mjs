import { expect, test } from 'bun:test'
import { handleChatCompletions } from '../src/openai.mjs'
import { SessionStore } from '../src/sessions.mjs'

test('failed turns invalidate the previously used upstream session', async () => {
  const ids = []
  const client = { async *sendStream(id) {
    ids.push(id)
    if (ids.length === 2) throw new Error('connection lost')
    yield { text: 'OK', sessionName: 'collections/test/sessions/1' }
  } }
  const sessions = new SessionStore()
  const first = [{ role: 'user', content: 'one' }]
  const second = [...first, { role: 'assistant', content: 'OK' }, { role: 'user', content: 'two' }]
  const send = messages => handleChatCompletions(new Request('http://example.test/v1/chat/completions', {
    method: 'POST', headers: { 'x-session-id': 's' }, body: JSON.stringify({ messages }),
  }), { client, sessions, maxRetries: 0 })
  await send(first)
  await send(second)
  await send(second)
  expect(ids).toEqual(['', 'collections/test/sessions/1', ''])
})

test('a partial streamed answer is not replayed after a transport failure', async () => {
  let attempts = 0
  const client = { async *sendStream() {
    attempts++
    yield { text: 'x'.repeat(150), sessionName: 'collections/test/sessions/1' }
    throw Object.assign(new Error('lost'), { status: 503 })
  } }
  const request = new Request('http://example.test/chat', { method: 'POST', body: JSON.stringify({ stream: true, messages: [{ role: 'user', content: 'test' }] }) })
  const response = await handleChatCompletions(request, { client, sessions: new SessionStore(), retryDelayMs: 0 })
  const output = await response.text()
  expect(attempts).toBe(1)
  expect(output).toContain('"error":')
})
