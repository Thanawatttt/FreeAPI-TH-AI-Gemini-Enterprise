import { expect, test } from 'bun:test'
import { GeminiEnterprisePlugin } from '../index.mjs'

test('changed credentials cannot reuse the previous account conversation', async () => {
  const originalFetch = globalThis.fetch
  let creates = 0
  globalThis.fetch = async url => {
    const path = String(url)
    if (path.includes('/auth/getoxsrf')) return Response.json({ xsrfToken: 'c3ludGhldGlj', keyId: 'test' })
    if (path.includes('/widgetCreateSession')) return Response.json({ session: { name: 'collections/test/sessions/' + (++creates) } })
    if (path.includes('/widgetStreamAssist')) return Response.json([{ streamAssistResponse: { answer: { replies: [{ groundedContent: { content: { text: 'OK' } } }] } } }])
    return new Response('')
  }
  try {
    const plugin = await GeminiEnterprisePlugin({})
    let auth = { cookies: { SID: 'first' }, tenant_id: 't', csesidx: 'c' }
    const { fetch } = await plugin.auth.loader(() => auth)
    const send = async messages => {
      const response = await fetch('https://gemini-enterprise.local/v1/chat/completions', {
        method: 'POST', headers: { 'x-session-id': 'same' }, body: JSON.stringify({ messages }),
      })
      return response.json()
    }
    const messages = [{ role: 'user', content: 'hello' }]
    await send(messages)
    auth = { ...auth, cookies: { SID: 'second' } }
    await send([...messages, { role: 'assistant', content: 'OK' }, { role: 'user', content: 'next' }])
    expect(creates).toBe(2)
  } finally { globalThis.fetch = originalFetch }
})

test('concurrent accounts do not share an in-flight credential exchange', async () => {
  const originalFetch = globalThis.fetch
  let release, started, exchanges = 0, creates = 0
  const gate = new Promise(resolve => { release = resolve })
  const ready = new Promise(resolve => { started = resolve })
  globalThis.fetch = async url => {
    const path = String(url)
    if (path.includes('/auth/getoxsrf')) {
      exchanges++
      if (exchanges === 1) { started(); await gate }
      return Response.json({ xsrfToken: 'c3ludGhldGlj', keyId: 'test' })
    }
    if (path.includes('/widgetCreateSession')) return Response.json({ session: { name: 'collections/test/sessions/' + (++creates) } })
    if (path.includes('/widgetStreamAssist')) return Response.json([{ streamAssistResponse: { answer: { replies: [{ groundedContent: { content: { text: 'OK' } } }] } } }])
    return new Response('')
  }
  try {
    const plugin = await GeminiEnterprisePlugin({})
    let auth = { cookies: { SID: 'first' }, tenant_id: 't', csesidx: 'c' }
    const { fetch } = await plugin.auth.loader(() => auth)
    const send = () => fetch('https://gemini-enterprise.local/v1/chat/completions', { method: 'POST', body: JSON.stringify({ messages: [{ role: 'user', content: 'hello' }] }) })
    const first = send()
    await ready
    auth = { ...auth, cookies: { SID: 'second' } }
    const second = send()
    await Bun.sleep(15)
    const count = exchanges
    release()
    await Promise.all([first, second])
    expect(count).toBe(2)
  } finally { release(); globalThis.fetch = originalFetch }
})
