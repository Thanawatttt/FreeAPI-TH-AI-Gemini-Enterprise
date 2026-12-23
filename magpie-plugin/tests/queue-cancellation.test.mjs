import { expect, test } from 'bun:test'
import { SessionQueue } from '../src/queue.mjs'
import { SessionStore } from '../src/sessions.mjs'
import { handleChatCompletions } from '../src/openai.mjs'

test('a canceled queued request exits promptly without running or releasing the active turn', async () => {
  const queue = new SessionQueue()
  let release, ran = false
  const gate = new Promise(resolve => { release = resolve })
  const first = queue.run('s', () => gate)
  const controller = new AbortController()
  const second = queue.run('s', async () => { ran = true }, controller.signal)
  controller.abort()
  const outcome = await Promise.race([second.then(() => 'ran', () => 'aborted'), Bun.sleep(40).then(() => 'waiting')])
  expect(outcome).toBe('aborted')
  expect(ran).toBe(false)
  release()
  await first
  await queue.run('s', async () => {})
  expect(ran).toBe(false)
})

test('non-streaming request aborted while queued returns 499 response instead of throwing', async () => {
  const sessions = new SessionStore()
  let releaseFirst
  const firstStarted = new Promise(resolve => {
    releaseFirst = resolve
  })
  let finishFirst
  const firstGate = new Promise(resolve => { finishFirst = resolve })

  const client = {
    async *sendStream() {
      releaseFirst()
      await firstGate
      yield { text: 'done', sessionName: 'collections/s1' }
    },
  }

  const req1 = new Request('https://gemini-enterprise.local/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-session-id': 'abort-test' },
    body: JSON.stringify({ model: 'gemini-3.8-flash', stream: false, messages: [{ role: 'user', content: 'first' }] }),
  })
  const p1 = handleChatCompletions(req1, { client, sessions })
  await firstStarted

  const controller = new AbortController()
  const req2 = new Request('https://gemini-enterprise.local/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-session-id': 'abort-test' },
    body: JSON.stringify({ model: 'gemini-3.8-flash', stream: false, messages: [{ role: 'user', content: 'second' }] }),
    signal: controller.signal,
  })
  const p2 = handleChatCompletions(req2, { client, sessions })
  controller.abort()

  const res2 = await p2
  expect(res2.status).toBe(499)
  const body2 = await res2.json()
  expect(body2.error?.type).toBe('request_cancelled')

  finishFirst()
  const res1 = await p1
  expect(res1.status).toBe(200)
})
