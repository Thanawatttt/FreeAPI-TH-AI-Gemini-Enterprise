import { expect, test } from 'bun:test'
import { StreamInterceptor } from '../src/streaming.mjs'

function parse(chunks) {
  const parser = new StreamInterceptor({ allowedTools: new Set(['echo']) })
  const outputs = chunks.map(chunk => parser.feedWithGate(chunk, () => false))
  outputs.push(parser.finish())
  return {
    text: outputs.map(o => o.text).join(''),
    thought: outputs.map(o => o.thought).join(''),
    calls: outputs.flatMap(o => o.toolCalls.map(c => ({ index: c.index, name: c.function.name, args: c.function.arguments }))),
    rejected: parser.rejected,
  }
}

for (const input of [
  'สวัสดี 😊 e\u0301\n**Summary**\nรายละเอียด',
  '<thought>summary</thought>คำตอบ 😊',
  '<tool_call>{"name":"echo","arguments":{"text":"สวัสดี 😊"}}</tool_call>',
  'Example:\n~~~xml\n<tool_call>{"name":"echo","arguments":{}}</tool_call>\n~~~\nDone',
]) {
  test(`stream output is independent of chunk boundaries for ${input.slice(0, 12)}`, () => {
    const expected = parse([input])
    for (let i = 0; i <= input.length; i++) expect(parse([input.slice(0, i), input.slice(i)])).toEqual(expected)
    expect(parse(input.split(''))).toEqual(expected)
  })
}
