import { expect, test } from 'bun:test'
import { handleChatCompletions } from '../src/openai.mjs'
import { SessionStore } from '../src/sessions.mjs'

test('canceling the SSE reader aborts upstream work', async () => {
  let started, aborted
  const ready = new Promise(resolve => { started = resolve })
  const stopped = new Promise(resolve => { aborted = resolve })
  const client = { async *sendStream(_id, _prompt, { signal }) {
    started()
    await new Promise(resolve => signal?.addEventListener('abort', () => { aborted(); resolve() }, { once: true }))
  } }
  const request = new Request('http://example.test/v1/chat/completions', { method: 'POST', body: JSON.stringify({ stream: true, messages: [{ role: 'user', content: 'test' }] }) })
  const response = await handleChatCompletions(request, { client, sessions: new SessionStore(), heartbeatMs: 0 })
  await ready
  await response.body.cancel()
  expect(await Promise.race([stopped.then(() => true), Bun.sleep(50).then(() => false)])).toBe(true)
})

test('canceling a streaming turn preserves existing session context', async () => {
  const sessions = new SessionStore()
  const firstMessages = [{ role: 'user', content: 'turn 1' }]
  const secondMessages = [
    { role: 'user', content: 'turn 1' },
    { role: 'assistant', content: 'reply 1' },
    { role: 'user', content: 'turn 2' },
  ]
  let started
  const ready = new Promise(resolve => { started = resolve })
  let callCount = 0
  const client = {
    async *sendStream(_id, _prompt, { signal }) {
      callCount++
      if (callCount === 1) {
        yield { text: 'reply 1', sessionName: 'collections/c/sessions/s1' }
        return
      }
      started()
      await new Promise(resolve => signal?.addEventListener('abort', resolve, { once: true }))
    },
  }
  const req1 = new Request('http://example.test/v1/chat/completions', {
    method: 'POST',
    headers: { 'x-session-id': 'keep-ctx' },
    body: JSON.stringify({ stream: false, messages: firstMessages }),
  })
  const res1 = await handleChatCompletions(req1, { client, sessions, heartbeatMs: 0 })
  expect(res1.status).toBe(200)

  const req2 = new Request('http://example.test/v1/chat/completions', {
    method: 'POST',
    headers: { 'x-session-id': 'keep-ctx' },
    body: JSON.stringify({ stream: true, messages: secondMessages }),
  })
  const res2 = await handleChatCompletions(req2, { client, sessions, heartbeatMs: 0 })
  await ready
  await res2.body.cancel()
  await Bun.sleep(20)

  const prepared = sessions.prepare('id:keep-ctx', secondMessages, 'gemini-3.8-flash')
  expect(prepared.isBootstrap).toBe(false)
  expect(prepared.conversationId).toBe('collections/c/sessions/s1')
})
