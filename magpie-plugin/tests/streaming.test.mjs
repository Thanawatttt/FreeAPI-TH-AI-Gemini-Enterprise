import { describe, expect, test } from "bun:test"
import { isRefusalText } from "../src/prompting.mjs"
import {
  RefusalDetected,
  StreamInterceptor,
} from "../src/streaming.mjs"

describe("StreamInterceptor", () => {
  test("extracts XML thought block before content", () => {
    const si = new StreamInterceptor({ gateChars: 5 })
    const c1 = si.feedWithGate("<thought>plan step 1</thought>Hello world!", isRefusalText)
    const c2 = si.finish()
    expect(c1.thought + c2.thought).toBe("plan step 1")
    expect(c1.text + c2.text).toBe("Hello world!")
  })

  test("extracts markdown thinking header block", () => {
    const si = new StreamInterceptor({ gateChars: 5 })
    const c1 = si.feedWithGate(
      "**Thinking Process**\n\nAnalyzing request.\n\nFinal answer here.",
      isRefusalText
    )
    const c2 = si.finish()
    expect(c1.thought + c2.thought).toContain("Thinking Process")
    expect(c1.text + c2.text).toBe("Final answer here.")
  })

  test("extracts <tool_call> across split chunk boundaries", () => {
    const allowed = new Set(["read_file"])
    const si = new StreamInterceptor({ allowedTools: allowed, gateChars: 1 })
    const parts = [
      "Checking now. <tool_",
      'call>{"name":"read_file",',
      '"arguments":{"path":"/tmp/a.txt"}}</tool_call>',
      " Done.",
    ]
    let text = ""
    const calls = []
    for (const p of parts) {
      const out = si.feedWithGate(p, isRefusalText)
      text += out.text
      calls.push(...out.toolCalls)
    }
    const tail = si.finish()
    text += tail.text
    calls.push(...tail.toolCalls)

    expect(calls.length).toBe(1)
    expect(calls[0].function.name).toBe("read_file")
    expect(JSON.parse(calls[0].function.arguments)).toEqual({ path: "/tmp/a.txt" })
    expect(text).toContain("Checking now.")
    expect(text).toContain("Done.")
  })

  test("triggers RefusalDetected before flushing gate", () => {
    const si = new StreamInterceptor({ gateChars: 120 })
    expect(() =>
      si.feedWithGate("I cannot assist with this request.", isRefusalText)
    ).toThrow(RefusalDetected)
  })

  test("preserves opening code fence emitted immediately after a tool_call", () => {
    const allowed = new Set(["read_file"])
    const si = new StreamInterceptor({ allowedTools: allowed, gateChars: 1 })
    const raw = '<tool_call>{"name":"read_file","arguments":{"path":"/tmp/a"}}</tool_call>\n```python\nprint(1)\n```'
    const c1 = si.feedWithGate(raw, isRefusalText)
    const c2 = si.finish()
    const calls = [...c1.toolCalls, ...c2.toolCalls]
    const text = c1.text + c2.text
    expect(calls.length).toBe(1)
    expect(text).toContain("```python")
    expect(text).toContain("print(1)")
  })
})
