import { expect, test } from 'bun:test'
import { handleChatCompletions } from '../src/openai.mjs'
import { SessionStore } from '../src/sessions.mjs'
import { DiscoveryEngineClient } from '../src/discovery-engine.mjs'

test('known model chat does not wait for catalog discovery', async () => {
  let release
  const catalog = new Promise(resolve => { release = resolve })
  const client = { fetchAvailableModels: () => catalog, async *sendStream() { yield { text: 'OK', sessionName: 's' } } }
  const request = new Request('http://example.test/v1/chat/completions', { method: 'POST', body: JSON.stringify({ model: 'gemini-3.8-flash', stream: true, messages: [{ role: 'user', content: 'test' }] }) })
  const pending = handleChatCompletions(request, { client, sessions: new SessionStore() })
  const result = await Promise.race([pending, new Promise(resolve => setTimeout(() => resolve(null), 50))])
  release([])
  expect(result).not.toBeNull()
  await result.text()
})

test('concurrent catalog discovery shares one upstream request', async () => {
  let requests = 0
  const client = new DiscoveryEngineClient({ auth: { cookies: { synthetic: 'x' } }, fetchImpl: async () => {
    requests++
    await new Promise(resolve => setTimeout(resolve, 10))
    return new Response('')
  } })
  await Promise.all(Array.from({ length: 4 }, () => client.fetchAvailableModels()))
  expect(requests).toBe(1)
})

test('concurrent JWT requests share one token fetch', async () => {
  let requests = 0
  const client = new DiscoveryEngineClient({ auth: { cookies: { synthetic: 'x' } }, fetchImpl: async () => {
    requests++
    await new Promise(resolve => setTimeout(resolve, 10))
    return Response.json({ xsrfToken: 'c3ludGhldGlj', keyId: 'test' })
  } })
  const tokens = await Promise.all(Array.from({ length: 4 }, () => client.getJwt()))
  expect(new Set(tokens).size).toBe(1)
  expect(requests).toBe(1)
})

test('aborting one JWT waiter does not cancel another', async () => {
  let release
  const gate = new Promise(resolve => { release = resolve })
  const client = new DiscoveryEngineClient({ auth: { cookies: { SID: 'synthetic' } }, fetchImpl: async () => {
    await gate
    return Response.json({ xsrfToken: 'c3ludGhldGlj', keyId: 'test' })
  } })
  const cancel = new AbortController()
  const first = client.getJwt(cancel.signal)
  const second = client.getJwt()
  cancel.abort()
  await expect(first).rejects.toThrow()
  release()
  expect(typeof await second).toBe('string')
})

test('old catalog responses cannot populate a changed account cache', async () => {
  let release
  const gate = new Promise(resolve => { release = resolve })
  const auth = { cookies: { SID: 'first' }, tenant_id: 't', csesidx: 'c' }
  const client = new DiscoveryEngineClient({ auth, fetchImpl: async () => {
    await gate
    return new Response('')
  } })
  const old = client.fetchAvailableModels()
  client.updateAuth({ ...auth, cookies: { SID: 'second' } })
  release()
  await old
  expect(client.cachedModels()).toBeUndefined()
})
