import { expect, test } from 'bun:test'
import { DiscoveryEngineClient } from '../src/discovery-engine.mjs'
import { StreamInterceptor } from '../src/streaming.mjs'
import { handleChatCompletions } from '../src/openai.mjs'
import { SessionStore } from '../src/sessions.mjs'
import { normalizeModelId } from '../src/models.mjs'

const encoder = new TextEncoder()

function chunkedJsonResponse(objects, delayMs = 0) {
  let i = 0
  return new Response(new ReadableStream({
    async pull(controller) {
      if (i >= objects.length) { controller.close(); return }
      if (delayMs > 0) await new Promise(r => setTimeout(r, delayMs))
      const prefix = i === 0 ? '[' : ','
      const suffix = i === objects.length - 1 ? ']' : ''
      controller.enqueue(encoder.encode(`${prefix}${JSON.stringify(objects[i])}${suffix}`))
      i++
    }
  }), { status: 200, headers: { 'content-type': 'application/json' } })
}

test('Critical 1: stale 401 in sendStream does not overwrite switched account auth or retry with new account', async () => {
  let release401
  const gate401 = new Promise(resolve => { release401 = resolve })
  let refreshCalls = 0
  const calls = []

  const client = new DiscoveryEngineClient({
    auth: { cookies: { SID: 'account-A' }, tenant_id: 't1', csesidx: 'c1' },
    refreshAuth: async () => {
      refreshCalls++
      return { cookies: { SID: 'A_refreshed' }, tenant_id: 't1', csesidx: 'c1' }
    },
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), cookie: init?.headers?.Cookie, auth: init?.headers?.Authorization })
      if (String(url).includes('widgetStreamAssist')) {
        await gate401
        return new Response('unauthorized', { status: 401 })
      }
      return new Response('{}', { status: 200 })
    }
  })

  // Seed valid JWT for Account A
  client._cachedJwt = { token: 'jwt-A', expMs: Date.now() + 120_000 }

  // Start Account A stream (will hang before returning 401)
  const streamPromise = (async () => {
    for await (const _ of client.sendStream('collections/a', 'secret A prompt')) {
      // consume
    }
  })()

  // Wait until fetch is issued
  await new Promise(r => setTimeout(r, 10))

  // Switch auth on the SAME tenant_id:csesidx to Account B
  client.updateAuth({ cookies: { SID: 'account-B' }, tenant_id: 't1', csesidx: 'c1' })
  client._cachedJwt = { token: 'jwt-B', expMs: Date.now() + 120_000 }
  const genB = client._generation

  // Release Account A's 401 response
  release401()

  await expect(streamPromise).rejects.toThrow(/401/)
  expect(refreshCalls).toBe(0)
  expect(client.auth.cookies.SID).toBe('account-B')
  expect(client._cachedJwt?.token).toBe('jwt-B')
  expect(client._generation).toBe(genB)
  // Must NOT retry widgetStreamAssist with Account B's JWT
  expect(calls.filter(c => c.url.includes('widgetStreamAssist'))).toHaveLength(1)
})

test('Critical 1: stale 401 in createConversation does not overwrite switched account auth', async () => {
  let release401
  const gate401 = new Promise(resolve => { release401 = resolve })
  let refreshCalls = 0
  let createCalls = 0

  const client = new DiscoveryEngineClient({
    auth: { cookies: { SID: 'account-A' }, tenant_id: 't1', csesidx: 'c1' },
    refreshAuth: async () => {
      refreshCalls++
      return { cookies: { SID: 'A_refreshed' }, tenant_id: 't1', csesidx: 'c1' }
    },
    fetchImpl: async (url) => {
      if (String(url).includes('widgetCreateSession')) {
        createCalls++
        await gate401
        return new Response('unauthorized', { status: 401 })
      }
      return new Response('{}', { status: 200 })
    }
  })

  client._cachedJwt = { token: 'jwt-A', expMs: Date.now() + 120_000 }
  const createPromise = client.createConversation()
  await new Promise(r => setTimeout(r, 10))

  client.updateAuth({ cookies: { SID: 'account-B' }, tenant_id: 't1', csesidx: 'c1' })
  client._cachedJwt = { token: 'jwt-B', expMs: Date.now() + 120_000 }
  const genB = client._generation

  release401()

  await expect(createPromise).rejects.toThrow(/401/)
  expect(refreshCalls).toBe(0)
  expect(client.auth.cookies.SID).toBe('account-B')
  expect(client._cachedJwt?.token).toBe('jwt-B')
  expect(client._generation).toBe(genB)
  expect(createCalls).toBe(1)
})

test('Critical 1: stale _loadJwt and _loadModels 401 do not call _tryRefresh after account switch', async () => {
  let releaseJwt
  const gateJwt = new Promise(resolve => { releaseJwt = resolve })
  let refreshCalls = 0

  const client = new DiscoveryEngineClient({
    auth: { cookies: { SID: 'account-A' }, tenant_id: 't1', csesidx: 'c1' },
    refreshAuth: async () => {
      refreshCalls++
      return { cookies: { SID: 'A_refreshed' }, tenant_id: 't1', csesidx: 'c1' }
    },
    fetchImpl: async () => {
      await gateJwt
      return new Response('HTTP 401 INVALID_CSESIDX', { status: 401 })
    }
  })

  const jwtPromise = client.getJwt()
  await new Promise(r => setTimeout(r, 10))

  client.updateAuth({ cookies: { SID: 'account-B' }, tenant_id: 't1', csesidx: 'c1' })
  const genB = client._generation
  releaseJwt()

  await expect(jwtPromise).rejects.toThrow(/401/)
  expect(refreshCalls).toBe(0)
  expect(client.auth.cookies.SID).toBe('account-B')
  expect(client._generation).toBe(genB)
})

test('Important 1: backtick inside thought block does not suppress tool call after thought', () => {
  const input = '<thought>Check `config</thought><tool_call>{"name":"demo","arguments":{"path":"/a"}}</tool_call>'
  const parser = new StreamInterceptor({ allowedTools: new Set(['demo']), gateChars: 120 })
  const a = parser.feedWithGate(input, () => false)
  const b = parser.finish()
  const calls = [...a.toolCalls, ...b.toolCalls]
  expect(calls).toHaveLength(1)
  expect(calls[0].function.name).toBe('demo')
  expect(a.text + b.text).toBe('')
})

test('Important 1: unmatched inline backtick or mid-line tildes do not suppress tool calls', () => {
  const cases = [
    'Note: `oops\n<tool_call>{"name":"demo","arguments":{}}</tool_call>',
    'Use ~~~ mid-line\n<tool_call>{"name":"demo","arguments":{}}</tool_call>',
  ]
  for (const input of cases) {
    const parser = new StreamInterceptor({ allowedTools: new Set(['demo']), gateChars: 120 })
    const a = parser.feedWithGate(input, () => false)
    const b = parser.finish()
    const calls = [...a.toolCalls, ...b.toolCalls]
    expect(calls).toHaveLength(1)
    expect(calls[0].function.name).toBe('demo')
  }
})

test('Important 1: nested backticks inside a 4-backtick fence stay literal', () => {
  const input = '````md\n```xml\n<tool_call>{"name":"demo","arguments":{}}</tool_call>\n```\n````'
  const parser = new StreamInterceptor({ allowedTools: new Set(['demo']), gateChars: 120 })
  const a = parser.feedWithGate(input, () => false)
  const b = parser.finish()
  expect([...a.toolCalls, ...b.toolCalls]).toHaveLength(0)
  expect(a.text + b.text).toBe(input)
})

test('Important 1: streaming 32 KiB with leading backtick stays fast (no O(N^2) rescan)', () => {
  const input = '`x` ' + 'a'.repeat(32 * 1024)
  const parser = new StreamInterceptor({ allowedTools: new Set(['demo']), gateChars: 120 })
  const t0 = performance.now()
  let out = ''
  for (let i = 0; i < input.length; i += 64) {
    out += parser.feed(input.slice(i, i + 64)).text
  }
  out += parser.finish().text
  const elapsed = performance.now() - t0
  expect(out.length).toBe(input.length)
  expect(elapsed).toBeLessThan(30)
})

test('Important 2: normalizeModelId matches MODEL_PREFIXES and fast-path agrees with resolveModel', async () => {
  expect(normalizeModelId('th-ai/gemini-4-argon')).toBe('gemini-4-argon')
  expect(normalizeModelId('freeapi/gemini-3.8-flash')).toBe('gemini-3.8-flash')

  let catalogCalls = 0
  const client = {
    refreshModelsInBackground() {},
    cachedModels() { return undefined },
    async fetchAvailableModels() {
      catalogCalls++
      return []
    },
    async *sendStream() {
      yield { text: 'OK', sessionName: 'collections/s1' }
    }
  }
  const sessions = new SessionStore()

  // Known model with th-ai/ prefix should NOT block on fetchAvailableModels
  const r1 = await handleChatCompletions(
    new Request('https://example.test/v1/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'th-ai/gemini-4-argon', messages: [{ role: 'user', content: 'hi' }] })
    }),
    { client, sessions }
  )
  const j1 = await r1.json()
  expect(catalogCalls).toBe(0)
  expect(j1.model).toBe('gemini-4-argon')

  // Unknown prefix google/gemini-4-argon must NOT silently fast-path to default model
  await handleChatCompletions(
    new Request('https://example.test/v1/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'google/gemini-4-argon', messages: [{ role: 'user', content: 'hi' }] })
    }),
    { client, sessions }
  )
  expect(catalogCalls).toBe(1)
})

test('Important 3: sendStream header timeout clears after headers arrive so longer streams finish', async () => {
  const client = new DiscoveryEngineClient({
    auth: { cookies: { SID: 'ok' }, tenant_id: 't1', csesidx: 'c1' },
    timeoutMs: 40,
    fetchImpl: async () => chunkedJsonResponse([
      { streamAssistResponse: { answer: { replies: [{ groundedContent: { content: { text: 'part1' } } }] } } },
      { streamAssistResponse: { answer: { replies: [{ groundedContent: { content: { text: 'part2' } } }] } } },
    ], 55)
  })
  client._cachedJwt = { token: 'jwt-ok', expMs: Date.now() + 120_000 }

  let text = ''
  for await (const chunk of client.sendStream('collections/s1', 'long stream')) {
    text += chunk.text
  }
  expect(text).toBe('part1part2')
})

test('Important 3: sendStream still aborts if headers never arrive within timeoutMs', async () => {
  const client = new DiscoveryEngineClient({
    auth: { cookies: { SID: 'ok' }, tenant_id: 't1', csesidx: 'c1' },
    timeoutMs: 30,
    fetchImpl: async (_url, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal.reason), { once: true })
    })
  })
  client._cachedJwt = { token: 'jwt-ok', expMs: Date.now() + 120_000 }

  await expect((async () => {
    for await (const _ of client.sendStream('collections/s1', 'hung header')) {
      // consume
    }
  })()).rejects.toThrow()
})
