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
