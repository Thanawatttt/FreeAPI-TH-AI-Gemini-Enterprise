import { expect, test } from 'bun:test'
import { DiscoveryEngineClient } from '../src/discovery-engine.mjs'

test('stream dispatch has a timeout when caller supplies a signal', async () => {
  let dispatchSignal
  const client = new DiscoveryEngineClient({ auth: { cookies: { SID: 'synthetic' } }, timeoutMs: 25,
    fetchImpl: async (_url, options) => {
      dispatchSignal = options.signal
      return new Promise((_, reject) => options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true }))
    },
  })
  client._cachedJwt = { token: 'synthetic', expMs: Date.now() + 60000 }
  const run = async () => { for await (const _ of client.sendStream('collections/test/sessions/1', 'test', { signal: new AbortController().signal })) {} }
  const result = await Promise.race([run().then(() => 'done', () => 'timeout'), Bun.sleep(100).then(() => 'hung')])
  expect(result).toBe('timeout')
  expect(dispatchSignal.aborted).toBe(true)
})
