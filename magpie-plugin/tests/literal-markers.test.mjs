import { expect, test } from 'bun:test'
import { StreamInterceptor } from '../src/streaming.mjs'

test('fenced and inline tool examples stay literal across every split', () => {
  const input = 'Example:\n```xml\n<tool_call>{"name":"demo","arguments":{}}</tool_call>\n```\nUse `<tool_call>` here.'
  for (let split = 0; split <= input.length; split++) {
    const parser = new StreamInterceptor({ allowedTools: new Set(['demo']) })
    const pieces = [parser.feed(input.slice(0, split)), parser.feed(input.slice(split)), parser.finish()]
    expect(pieces.map(p => p.text).join('')).toBe(input)
    expect(pieces.flatMap(p => p.toolCalls)).toHaveLength(0)
  }
})

test('tool arguments may contain a literal closing marker', () => {
  const input = '<tool_call>{"name":"demo","arguments":{"text":"literal </tool_call> here"}}</tool_call>'
  for (let split = 0; split <= input.length; split++) {
    const parser = new StreamInterceptor({ allowedTools: new Set(['demo']) })
    const pieces = [parser.feed(input.slice(0, split)), parser.feed(input.slice(split)), parser.finish()]
    const calls = pieces.flatMap(p => p.toolCalls)
    expect(calls).toHaveLength(1)
    expect(JSON.parse(calls[0].function.arguments).text).toBe('literal </tool_call> here')
    expect(pieces.map(p => p.text).join('')).toBe('')
  }
})
