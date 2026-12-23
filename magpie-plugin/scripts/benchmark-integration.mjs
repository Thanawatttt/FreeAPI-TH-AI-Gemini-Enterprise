import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = resolve(process.argv[2] || '.')
const n = Number(process.argv[3] || 20)
if (!Number.isInteger(n) || n < 1) throw new Error('Invalid sample count')
const load = p => import(pathToFileURL(resolve(root, p)).href)
const [{ DiscoveryEngineClient }, { handleChatCompletions }, { SessionStore }] = await Promise.all([
  load('src/discovery-engine.mjs'), load('src/openai.mjs'), load('src/sessions.mjs'),
])
function stats(xs) {
  if (!xs.length) return null
  const sorted = [...xs].sort((a,b) => a-b)
  const at = p => +sorted[Math.ceil(p * sorted.length) - 1].toFixed(3)
  return { n: xs.length, p50: at(.5), p95: at(.95), max: at(1) }
}
function setup() {
  const counts = { catalog: 0, jwt: 0, create: 0, stream: 0 }
  const client = new DiscoveryEngineClient({
    auth: { cookies: { SID: 'synthetic' }, tenant_id: 'test', csesidx: 'test' },
    fetchImpl: async url => {
      const path = String(url)
      if (path.includes('/auth/getoxsrf')) {
        counts.jwt++; await Bun.sleep(10)
        return Response.json({ xsrfToken: 'c3ludGhldGlj', keyId: 'test' })
      }
      if (path.includes('/widgetCreateSession')) {
        const id = ++counts.create; await Bun.sleep(15)
        return Response.json({ session: { name: 'collections/test/sessions/' + id } })
      }
      if (path.includes('/widgetStreamAssist')) {
        counts.stream++; await Bun.sleep(20)
        return Response.json([{ streamAssistResponse: { answer: { replies: [{ groundedContent: { content: { text: 'OK' } } }] } } }])
      }
      counts.catalog++; await Bun.sleep(20)
      return new Response('')
    },
  })
  return { client, counts, sessions: new SessionStore() }
}
async function turn(state, id, messages) {
  const start = performance.now()
  const request = new Request('http://example.test/v1/chat/completions', {
    method: 'POST', headers: { 'x-session-id': id },
    body: JSON.stringify({ model: 'gemini-3.8-flash', stream: true, messages }),
  })
  const response = await handleChatCompletions(request, { ...state, heartbeatMs: 0, maxRetries: 0 })
  const reader = response.body.getReader(), decoder = new TextDecoder()
  let first = null, role = null, output = ''
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    output += decoder.decode(value, { stream: true })
    if (role === null && output.includes('"role":"assistant"')) role = performance.now() - start
    if (first === null && output.includes('"content":"OK"')) first = performance.now() - start
  }
  if (first === null || !output.includes('data: [DONE]')) throw new Error('Invalid completion')
  return { first, role, total: performance.now() - start }
}
const initial = [{ role: 'user', content: 'hello' }]
const continued = [...initial, { role: 'assistant', content: 'OK' }, { role: 'user', content: 'continue' }]
const scenarios = {}
for (const kind of ['cold', 'continued', 'parallel_1', 'parallel_2', 'parallel_4']) {
  const samples = [], counts = { catalog: 0, jwt: 0, create: 0, stream: 0 }
  for (let i = -20; i < n; i++) {
    const state = setup()
    if (kind === 'continued') await turn(state, 's', initial)
    const before = { ...state.counts }
    const width = kind.startsWith('parallel') ? Number(kind.split('_')[1]) : 1
    const batch = await Promise.all(Array.from({ length: width }, (_, j) => turn(state, String(kind === 'continued' ? 's' : j), kind === 'continued' ? continued : initial)))
    await state.client._modelsFlight?.catch(() => {})
    if (i >= 0) {
      samples.push(...batch)
      for (const key of Object.keys(counts)) counts[key] += state.counts[key] - before[key]
    }
  }
  scenarios[kind] = { first_ms: stats(samples.map(s => s.first)), role_ms: stats(samples.map(s => s.role)), total_ms: stats(samples.map(s => s.total)), errors: 0, upstream: counts }
}
console.log(JSON.stringify({ mode: 'synthetic transport, real client and adapter', runtime: Bun.version, timestamp: new Date().toISOString(), warmup: 20, rounds: n, delays_ms: { catalog: 20, jwt: 10, create: 15, stream: 20 }, scenarios }, null, 2))
