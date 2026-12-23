import { describe, expect, test } from "bun:test"
import { isRefusalText, refusalPossible } from "../src/prompting.mjs"
import { RefusalDetected, StreamInterceptor } from "../src/streaming.mjs"

function firstOutputAt(text, options) {
  const parser = new StreamInterceptor(options)
  let fed = 0
  for (let i = 0; i < text.length; i += 4) {
    const chunk = text.slice(i, i + 4)
    fed += chunk.length
    const out = parser.feedWithGate(chunk, isRefusalText)
    if (out.text || out.thought || out.toolCalls.length) return fed
  }
  return -1
}

function outcome(chunks) {
  const parser = new StreamInterceptor({ gateChars: 120, refusalPossible })
  try {
    const outputs = chunks.map((chunk) => parser.feedWithGate(chunk, isRefusalText))
    outputs.push(parser.finish())
    return outputs.map((item) => item.text + item.thought).join("")
  } catch (error) {
    if (error instanceof RefusalDetected) return "REFUSAL"
    throw error
  }
}

describe("refusal gate", () => {
  test("detects leading English and Thai refusals", () => {
    expect(isRefusalText("I cannot assist with that request.")).toBe(true)
    expect(isRefusalText("  I'm sorry, but I can't help with that.")).toBe(true)
    expect(isRefusalText("**I cannot help with this.**")).toBe(true)
    expect(isRefusalText("ขออภัย ฉันไม่สามารถช่วยเหลือเรื่องนี้ได้")).toBe(true)
    expect(isRefusalText("This request violates our policy.")).toBe(true)
  })

  test("does not classify a refusal phrase after normal answer text", () => {
    expect(isRefusalText("Here is the error text: I cannot assist with that request.")).toBe(false)
    expect(isRefusalText("I'm sorry for the delay, here is the code.")).toBe(false)
  })

  test("knows when an initial prefix can still become a refusal", () => {
    for (const prefix of ["", "  ", "I", "I c", "I'm sorry, but", "ขอ", "**"])
      expect(refusalPossible(prefix)).toBe(true)
    for (const prefix of ["Sure", "I'll read", "สวัสดี", "<thought>"])
      expect(refusalPossible(prefix)).toBe(false)
  })

  test("releases ordinary output before gateChars once refusal is impossible", () => {
    const ordinary = "Sure, here is the updated function with a concise explanation of the change."
    expect(firstOutputAt(ordinary, { gateChars: 120 })).toBe(-1)
    expect(firstOutputAt(ordinary, { gateChars: 120, refusalPossible })).toBeLessThanOrEqual(40)
  })

  test("still detects a refusal split into one-character chunks", () => {
    const parser = new StreamInterceptor({ gateChars: 120, refusalPossible })
    expect(() => {
      for (const char of "I cannot assist with that request.") parser.feedWithGate(char, isRefusalText)
    }).toThrow(RefusalDetected)
  })

  test("gate outcome stays invariant across chunk boundaries", () => {
    for (const input of [
      "I cannot assist with that request.",
      "ขออภัย ฉันไม่สามารถช่วยเหลือเรื่องนี้ได้",
      "Sure — here is the fix. More details follow.",
      "<thought>plan</thought>Answer",
    ]) {
      const expected = outcome([input])
      for (let split = 0; split <= input.length; split++)
        expect(outcome([input.slice(0, split), input.slice(split)])).toBe(expected)
      expect(outcome(input.split(""))).toBe(expected)
    }
  })
})
