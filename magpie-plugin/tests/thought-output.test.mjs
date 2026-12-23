import { expect, test } from 'bun:test'
import { handleChatCompletions } from '../src/openai.mjs'
import { SessionStore } from '../src/sessions.mjs'

test('ordinary Markdown heading and body are preserved without duplicate reasoning', async () => {
  const client = { async *sendStream() { yield { text: '**Planning a trip**\nVisit Chiang Rai.', sessionName: 's' } } }
  const request = new Request('http://example.test/v1/chat/completions', { method: 'POST', body: JSON.stringify({ messages: [{ role: 'user', content: 'test' }] }) })
  const response = await handleChatCompletions(request, { client, sessions: new SessionStore() })
  const message = (await response.json()).choices[0].message
  expect(message.content).toBe('**Planning a trip**\nVisit Chiang Rai.')
  expect(message.reasoning_content).toBeUndefined()
})
