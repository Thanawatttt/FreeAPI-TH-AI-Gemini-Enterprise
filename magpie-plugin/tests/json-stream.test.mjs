import { expect, test } from 'bun:test'
import { parseJsonStream } from '../src/discovery-engine.mjs'

const streamBytes = text => new ReadableStream({ start(controller) {
  for (const byte of new TextEncoder().encode(text)) controller.enqueue(Uint8Array.of(byte))
  controller.close()
} })
async function collect(body) { const out = []; for await (const item of parseJsonStream(body)) out.push(item); return out }

test('fragmented UTF-8 and escaped nested JSON are preserved', async () => {
  const input = [{ x: { text: 'สวัสดี 😊 " }' } }, { n: 2 }]
  expect(await collect(streamBytes(JSON.stringify(input)))).toEqual(input)
})
test('truncated JSON is reported', async () => {
  await expect(collect(streamBytes('[{"x":'))).rejects.toThrow()
})
test('malformed JSON is reported', async () => {
  await expect(collect(streamBytes('[{bad}]'))).rejects.toThrow()
})
