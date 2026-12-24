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
  const client = new DiscoveryEngineClient({ auth: { csesidx: '123', cookies: { synthetic: 'x' } }, fetchImpl: async () => {
    requests++
    await new Promise(resolve => setTimeout(resolve, 10))
    return new Response('')
  } })
  await Promise.all(Array.from({ length: 4 }, () => client.fetchAvailableModels()))
  expect(requests).toBe(1)
})

test('concurrent JWT requests share one token fetch', async () => {
  let requests = 0
  const client = new DiscoveryEngineClient({ auth: { csesidx: '123', cookies: { synthetic: 'x' } }, fetchImpl: async () => {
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
  const client = new DiscoveryEngineClient({ auth: { csesidx: '123', cookies: { SID: 'synthetic' } }, fetchImpl: async () => {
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

test('missing session index never reuses a previous account or contacts Google', async () => {
  const { DEFAULT_CSESIDX } = await import('../src/auth.mjs')
  expect(DEFAULT_CSESIDX).toBe(process.env.AIPASS_DISCOVERY_ENGINE_CSESIDX || '')
  if (DEFAULT_CSESIDX) return
  let requests = 0
  const client = new DiscoveryEngineClient({
    auth: { csesidx: '123', cookies: { synthetic: 'old' } },
    fetchImpl: async () => { requests++; throw new Error('unexpected request') },
  })
  client.updateAuth({ cookies: { synthetic: 'new' } })
  await client.fetchAvailableModels()
  await expect(client.getJwt()).rejects.toThrow('Missing session index')
  expect(requests).toBe(0)
})

for (const status of ['INVALID_CSESIDX', 'EXPIRED_SIGN_IN']) {
  test('reports ' + status + ' without echoing private response text', async () => {
    const client = new DiscoveryEngineClient({
      auth: { csesidx: '123', cookies: { synthetic: 'x' } },
      fetchImpl: async () => new Response(")]}'\n" + JSON.stringify({ status, message: 'private' }), { status: 401 }),
    })
    const error = await client.getJwt().catch(err => err)
    expect(error.message).toContain(status)
    expect(error.message).not.toContain('private')
  })
}
