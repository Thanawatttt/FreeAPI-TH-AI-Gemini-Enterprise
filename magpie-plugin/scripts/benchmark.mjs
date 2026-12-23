import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { performance } from 'node:perf_hooks'

const root = resolve(process.argv[2] || '.')
const count = Number(process.argv[3] || 20)
if (!Number.isInteger(count) || count < 1) throw new Error('Invalid sample count')
const load = path => import(pathToFileURL(resolve(root, path)).href)
const [{ handleChatCompletions }, { SessionStore }, { StreamInterceptor }, { DiscoveryEngineClient, parseJsonStream }] = await Promise.all([
  load('src/openai.mjs'), load('src/sessions.mjs'), load('src/streaming.mjs'), load('src/discovery-engine.mjs'),
])
const stats = values => {
  const sorted = [...values].sort((a, b) => a - b)
  const at = p => +sorted[Math.ceil(p * sorted.length) - 1].toFixed(3)
  return { n: sorted.length, p50: at(.5), p95: at(.95), max: at(1) }
}
async function measure(fn) {
  for (let i = 0; i < 20; i++) await fn()
  const samples = []
  for (let i = 0; i < count; i++) {
    const start = performance.now()
    const data = await fn()
    samples.push({ ms: performance.now() - start, ...data })
  }
  return samples
}
const results = {}
for (const stream of [false, true]) {
  const samples = await measure(async () => {
    let catalogs = 0, first = null
    const client = { async fetchAvailableModels() { catalogs++; await Bun.sleep(20); return [] },
      async *sendStream() { yield { text: 'OK', sessionName: 'synthetic' } } }
    const request = new Request('http://example.test/v1/chat/completions', { method: 'POST', body: JSON.stringify({ model: 'gemini-3.8-flash', stream, messages: [{ role: 'user', content: 'test' }] }) })
    const start = performance.now()
    const response = await handleChatCompletions(request, { client, sessions: new SessionStore() })
    if (stream) {
      const reader = response.body.getReader(); const decoder = new TextDecoder(); let text = ''
      while (true) {
        const { done, value } = await reader.read(); if (done) break
        text += decoder.decode(value, { stream: true })
        if (first === null && /"content":"OK"/.test(text)) first = performance.now() - start
      }
    } else { const body = await response.json(); if (body.choices[0].message.content === 'OK') first = performance.now() - start }
    return { first, catalogs }
  })
  results[stream ? 'chat_stream_mock_catalog_20ms' : 'chat_json_mock_catalog_20ms'] = {
    total_ms: stats(samples.map(s => s.ms)), first_meaningful_ms: stats(samples.map(s => s.first)),
    catalog_calls: samples.reduce((a, s) => a + s.catalogs, 0), errors: samples.filter(s => s.first === null).length,
  }
}
for (const size of [1024, 32768, 102400, 1048576]) {
  for (const chunk of [1, 8, 64, 1024, 16384]) {
    const input = 'x'.repeat(size)
    // Large, tiny-chunk combinations are sampled separately to keep runs bounded.
    if (size / chunk > 8192) continue
    const samples = await measure(async () => {
      const parser = new StreamInterceptor({ noThought: true })
      let length = 0
      for (let i = 0; i < input.length; i += chunk) length += parser.feed(input.slice(i, i + chunk)).text.length
      length += parser.finish().text.length
      if (length !== size) throw new Error('Parser output length mismatch')
      return {}
    })
    results[`parser_${size}B_chunk_${chunk}`] = { total_ms: stats(samples.map(s => s.ms)) }
  }
}
for (const size of [1024, 32768, 102400, 1048576]) {
  for (const chunk of [1, 8, 64, 1024, 16384]) {
    if (size / chunk > (size > 1024 ? 64 : 1024)) continue
    const bytes = new TextEncoder().encode(JSON.stringify([{ text: 'x'.repeat(size) }]))
    const samples = await measure(async () => {
      const body = new ReadableStream({ start(controller) {
        for (let i = 0; i < bytes.length; i += chunk) controller.enqueue(bytes.subarray(i, i + chunk))
        controller.close()
      } })
      let length = 0
      for await (const object of parseJsonStream(body)) length += object.text.length
      if (length !== size) throw new Error('JSON output length mismatch')
      return { length }
    })
    results[`json_${size}B_chunk_${chunk}`] = { total_ms: stats(samples.map(s => s.ms)) }
  }
}
let requests = 0
const client = new DiscoveryEngineClient({ auth: { cookies: { synthetic: 'x' } }, fetchImpl: async () => { requests++; await Bun.sleep(10); return new Response('') } })
await Promise.all(Array.from({ length: 4 }, () => client.fetchAvailableModels()))
results.concurrent_catalog = { callers: 4, upstream_requests: requests }
console.log(JSON.stringify({ runtime: Bun.version, timestamp: new Date().toISOString(), warmup: 20, samples: count, mode: 'synthetic local; no live upstream', rss_bytes: process.memoryUsage().rss, results }, null, 2))
