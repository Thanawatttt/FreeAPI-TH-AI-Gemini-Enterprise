/**
 * Incremental stream interceptor separating thought/reasoning,
 * plain content, and tool-call markers with zero-latency sliding window.
 * Ported from streaming.py.
 */

import { randomUUID } from "node:crypto"
import { TOOL_SENTINEL } from "./prompting.mjs"

export const STREAM_KEEP = 32
export const MARKER_NONE = -1
export const MARKER_INCOMPLETE = -2

const START_WORDS = ["TOOL_CALL", "tool_call"]
const END_WORDS = ["END_TOOL_CALL", "/tool_call", "tool_call"]

const THOUGHT_TITLE_KEYWORDS = new Set([
  "thought",
  "thinking",
  "thinking process",
  "reasoning",
  "internal monologue",
  "chain of thought",
  "observation",
  "plan",
])

const THOUGHT_HEADER_RE = /^\s*\*\*(.+?)\*\*\s*\n+/s
const XML_THOUGHT_START_RE = /^\s*<(thought|think|reasoning)>/i

export class RefusalDetected extends Error {
  /** @param {string} raw */
  constructor(raw) {
    super(`Refusal detected in upstream stream: ${String(raw).slice(0, 100)}`)
    this.name = "RefusalDetected"
    this.raw = raw
  }
}

function isThoughtHeader(title) {
  const cleaned = String(title || "").trim().toLowerCase()
  if (THOUGHT_TITLE_KEYWORDS.has(cleaned)) return true
  const words = cleaned.split(/\s+/).filter(Boolean)
  if (words.length > 0 && (words[0].endsWith("ing") || words[words.length - 1].endsWith("ing"))) {
    return true
  }
  return false
}

function bracketRunBack(s, i, ch) {
  let n = 0
  while (i - n - 1 >= 0 && s[i - n - 1] === ch) n++
  return n
}

function bracketRunForward(s, ch) {
  let n = 0
  while (n < s.length && s[n] === ch) n++
  return n
}

/**
 * Find the earliest tool marker framed by `<...>` or sentinel.
 * @param {string} text
 * @param {"start" | "end"} markerType
 * @param {boolean} [final]
 * @returns {[number, number]} `[index, length]` or `[MARKER_NONE | MARKER_INCOMPLETE, 0]`
 */
export function findMarker(text, markerType, final = false) {
  let targetWords
  if (markerType === "start") {
    const idx = text.indexOf(TOOL_SENTINEL)
    if (idx >= 0) return [idx, TOOL_SENTINEL.length]
    if (!final) {
      for (let k = 1; k < TOOL_SENTINEL.length; k++) {
        if (text.length >= k && TOOL_SENTINEL.startsWith(text.slice(-k))) {
          return [MARKER_INCOMPLETE, 0]
        }
      }
    }
    targetWords = START_WORDS
  } else {
    targetWords = END_WORDS
  }

  /** @type {Array<[number, number]>} */
  const candidates = []

  for (const word of targetWords) {
    let fromIdx = 0
    while (fromIdx < text.length) {
      const found = text.indexOf(word, fromIdx)
      if (found < 0) {
        if (!final) {
          for (let k = 1; k < word.length; k++) {
            const prefix = word.slice(0, k)
            if (text.endsWith(prefix)) {
              const lead = bracketRunBack(text, text.length - prefix.length, "<")
              if (lead >= 1 && lead <= 4) {
                return [MARKER_INCOMPLETE, 0]
              }
            }
          }
        }
        break
      }

      const lead = bracketRunBack(text, found, "<")
      if (lead < 1 || lead > 4) {
        fromIdx = found + word.length
        continue
      }

      const after = text.slice(found + word.length)
      const trail = bracketRunForward(after, ">")
      if (trail > 4) {
        fromIdx = found + word.length
        continue
      }

      if (trail === after.length && !final && trail < 4) {
        return [MARKER_INCOMPLETE, 0]
      }

      if (trail >= 1) {
        candidates.push([found - lead, lead + word.length + trail])
      }
      fromIdx = found + word.length
    }
  }

  if (candidates.length > 0) {
    candidates.sort((a, b) => a[0] - b[0])
    return candidates[0]
  }

  if (!final) {
    const trailing = bracketRunBack(text, text.length, "<")
    if (trailing >= 1 && trailing <= 4) {
      return [MARKER_INCOMPLETE, 0]
    }
  }

  return [MARKER_NONE, 0]
}

function stripFences(raw) {
  let s = String(raw || "").trim()
  if (s.startsWith("```json")) s = s.slice(7).trim()
  else if (s.startsWith("```")) s = s.slice(3).trim()
  if (s.endsWith("```")) s = s.slice(0, -3).trim()
  return s
}

/**
 * Parse a JSON tool payload (single call or `{ tool_calls: [...] }`).
 * @param {string} raw
 * @param {Set<string> | null} [allowedTools]
 * @returns {Array<[string, Record<string, any>]>}
 */
export function parseToolPayload(raw, allowedTools = null) {
  const clean = stripFences(raw)
  let data
  try {
    data = JSON.parse(clean)
  } catch {
    return []
  }

  /** @type {Array<[string, Record<string, any>]>} */
  const calls = []
  if (!data || typeof data !== "object" || Array.isArray(data)) return calls

  const normalizeArgs = (args) => {
    if (typeof args === "string") {
      try {
        const parsed = JSON.parse(args)
        return parsed && typeof parsed === "object" && !Array.isArray(parsed)
          ? parsed
          : {}
      } catch {
        return {}
      }
    }
    return args && typeof args === "object" && !Array.isArray(args) ? args : {}
  }

  if (Array.isArray(data.tool_calls)) {
    for (const tc of data.tool_calls) {
      if (!tc || typeof tc !== "object") continue
      const name = tc.name || tc.function?.name
      const args = normalizeArgs(
        tc.arguments !== undefined ? tc.arguments : tc.function?.arguments
      )
      if (name && (allowedTools === null || allowedTools.size === 0 || allowedTools.has(String(name)))) {
        calls.push([String(name), args])
      }
    }
    return calls
  }

  const name = data.name || data.tool || data.function?.name
  const args = normalizeArgs(
    data.arguments !== undefined
      ? data.arguments
      : data.parameters !== undefined
        ? data.parameters
        : data.function?.arguments
  )
  if (name && (allowedTools === null || allowedTools.size === 0 || allowedTools.has(String(name)))) {
    calls.push([String(name), args])
  }
  return calls
}

function makeToolCallId() {
  return `call_${randomUUID().replace(/-/g, "").slice(0, 24)}`
}

export class StreamInterceptor {
  /**
   * @param {{ allowedTools?: Set<string> | null, gateChars?: number }} [opts]
   */
  constructor({ allowedTools = null, gateChars = 120, validate = null, noThought = false } = {}) {
    this.allowedTools = allowedTools
    this.validate = validate
    /** @type {string[]} reasons for tool blocks that were held back */
    this.rejected = []
    /** raw model text (for debugging) */
    this.raw = ""
    this.gateChars = gateChars
    this._gated = true
    this._gateBuffer = ""
    this._buffer = ""
    this._offset = 0
    this._callIndex = 0
    this._pendingSep = false
    this._inToolBlock = false
    this._toolStartLen = 0
    this._toolBodyStart = 0
    this._inThoughtPhase = !noThought
  }

  /**
   * Feed a chunk through the refusal gate before releasing initial bytes.
   * @param {string} chunk
   * @param {(text: string) => boolean} refusalChecker
   */
  feedWithGate(chunk, refusalChecker) {
    this.raw += chunk
    if (this._gated) {
      this._gateBuffer += chunk
      if (refusalChecker(this._gateBuffer)) {
        throw new RefusalDetected(this._gateBuffer)
      }
      if (this._gateBuffer.length >= this.gateChars) {
        this._gated = false
        const unbuffered = this._gateBuffer
        this._gateBuffer = ""
        return this.feed(unbuffered)
      }
      const [sIdx] = findMarker(this._gateBuffer, "start", false)
      if (
        sIdx >= 0 ||
        XML_THOUGHT_START_RE.test(this._gateBuffer) ||
        THOUGHT_HEADER_RE.test(this._gateBuffer)
      ) {
        this._gated = false
        const unbuffered = this._gateBuffer
        this._gateBuffer = ""
        return this.feed(unbuffered)
      }
      return { text: "", toolCalls: [], thought: "" }
    }
    return this.feed(chunk)
  }

  /** @param {string} chunk */
  feed(chunk) {
    this._buffer += chunk
    return this._drain(false)
  }

  finish() {
    if (this._gated && this._gateBuffer) {
      this._gated = false
      this._buffer += this._gateBuffer
      this._gateBuffer = ""
    }
    const chunk = this._drain(true)
    this._offset = this._buffer.length
    return chunk
  }

  /**
   * Parse + validate one tool block. Invalid blocks are held back (not emitted as text)
   * and recorded in `this.rejected` so the caller can run a repair pass.
   */
  _accept(rawPayload) {
    const parsed = parseToolPayload(rawPayload, null)
    if (parsed.length === 0) {
      this.rejected.push("invalid tool call payload (not valid JSON or wrong shape)")
      return []
    }
    const out = []
    for (const [name, args] of parsed) {
      const check = this.validate
        ? this.validate(name, args)
        : { ok: !this.allowedTools || this.allowedTools.size === 0 || this.allowedTools.has(name), error: `Unknown tool "${name}"` }
      if (!check.ok) {
        this.rejected.push(check.error || `invalid call to ${name}`)
        continue
      }
      out.push({
        index: this._callIndex++,
        id: makeToolCallId(),
        type: "function",
        function: { name: check.name || name, arguments: JSON.stringify(check.args || args) },
      })
    }
    return out
  }

  /** @param {boolean} final */
  _drain(final) {
    const thoughtParts = []
    const contentParts = []
    const emittedCalls = []

    // 1. Thought / reasoning extraction phase at stream start
    while (this._inThoughtPhase) {
      const rest = this._buffer.slice(this._offset)
      if (!rest) break

      const xmlMatch = rest.match(XML_THOUGHT_START_RE)
      if (xmlMatch) {
        const tagOpen = xmlMatch[0]
        const tagName = xmlMatch[1].toLowerCase()
        const closeTag = `</${tagName}>`
        const tagEnd = rest.toLowerCase().indexOf(closeTag, tagOpen.length)
        if (tagEnd >= 0) {
          thoughtParts.push(rest.slice(tagOpen.length, tagEnd))
          this._offset += tagEnd + closeTag.length
          continue
        }
        if (final) {
          thoughtParts.push(rest.slice(tagOpen.length))
          this._offset = this._buffer.length
          break
        }
        return { text: "", toolCalls: [], thought: thoughtParts.join("") }
      }

      const hdrMatch = rest.match(THOUGHT_HEADER_RE)
      if (hdrMatch) {
        const title = hdrMatch[1]
        if (isThoughtHeader(title)) {
          const bodyStart = hdrMatch[0].length
          const bodyRest = rest.slice(bodyStart)
          const sepIdx = bodyRest.indexOf("\n\n")
          if (sepIdx >= 0) {
            const blockLen = bodyStart + sepIdx + 2
            thoughtParts.push(rest.slice(0, blockLen))
            this._offset += blockLen
            continue
          }
          if (final) {
            thoughtParts.push(rest)
            this._offset = this._buffer.length
            break
          }
          return { text: "", toolCalls: [], thought: thoughtParts.join("") }
        }
        this._inThoughtPhase = false
        break
      }

      const stripped = rest.trim()
      if (
        !final &&
        (stripped === "*" ||
          stripped === "**" ||
          stripped === "<" ||
          ["thought", "think", "reasoning"].some((t) => {
            for (let k = 2; k <= t.length + 1; k++) {
              if (stripped.startsWith(`<${t}`.slice(0, k))) return true
            }
            return false
          }))
      ) {
        return { text: "", toolCalls: [], thought: thoughtParts.join("") }
      }

      this._inThoughtPhase = false
      break
    }

    // 2. Content & tool-call marker extraction loop
    while (true) {
      if (this._pendingSep) {
        while (
          this._offset < this._buffer.length &&
          " \t\r\n".includes(this._buffer[this._offset])
        ) {
          this._offset++
        }
        if (this._buffer.slice(this._offset).startsWith("```")) {
          const endLine = this._buffer.indexOf("\n", this._offset)
          if (endLine >= 0) {
            this._offset = endLine + 1
          } else if (final) {
            this._offset = this._buffer.length
          } else {
            break
          }
        }
        this._pendingSep = false
      }

      if (!this._inToolBlock) {
        const rest = this._buffer.slice(this._offset)
        const [start, markerLen] = findMarker(rest, "start", final)

        if (start === MARKER_INCOMPLETE) break

        if (start < 0) {
          if (final) {
            if (rest) {
              contentParts.push(rest)
              this._offset = this._buffer.length
            }
            break
          }
          if (rest.length > STREAM_KEEP) {
            const cut = rest.length - STREAM_KEEP
            contentParts.push(rest.slice(0, cut))
            this._offset += cut
          }
          break
        }

        if (start > 0) {
          contentParts.push(rest.slice(0, start))
          this._offset += start
        }

        this._inToolBlock = true
        this._toolStartLen = markerLen
        this._toolBodyStart = this._offset + markerLen
        this._offset = this._toolBodyStart
      }

      const bodyRest = this._buffer.slice(this._offset)
      const [endIdx, endMarkerLen] = findMarker(bodyRest, "end", final)

      if (endIdx === MARKER_INCOMPLETE) break

      if (endIdx < 0) {
        if (final) {
          const rawPayload = this._buffer.slice(this._toolBodyStart)
          emittedCalls.push(...this._accept(rawPayload))
          this._offset = this._buffer.length
          this._inToolBlock = false
          break
        }
        break
      }

      const endPos = this._offset + endIdx
      const rawPayload = this._buffer.slice(this._toolBodyStart, endPos)
      emittedCalls.push(...this._accept(rawPayload))

      this._offset = endPos + endMarkerLen
      this._inToolBlock = false
      this._pendingSep = true
    }

    return {
      text: contentParts.join(""),
      toolCalls: emittedCalls,
      thought: thoughtParts.join(""),
    }
  }
}
