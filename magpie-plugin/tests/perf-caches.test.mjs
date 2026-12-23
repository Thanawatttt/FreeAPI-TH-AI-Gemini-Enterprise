import { expect, test } from "bun:test"
import { messageFingerprint } from "../src/prompting.mjs"
test("messageFingerprint memoizes immutable message objects and stays structural", () => {
  const message = { role: "user", content: "a" }
  const first = messageFingerprint(message)
  expect(first).toMatch(/^[0-9a-f]{64}$/)
  message.content = "b"
  expect(messageFingerprint(message)).toBe(first)
  expect(messageFingerprint({ role: "user", content: "b" })).not.toBe(first)
  expect(messageFingerprint({ content: "a", role: "user" })).toBe(first)
})

import { compactCatalog, toolTextCacheSize } from "../src/tool-catalog.mjs"

const TOOLS_JSON = JSON.stringify([
  { type: "function", function: { name: "read_file", description: "Read a file. Returns text.", parameters: { type: "object", properties: { path: { type: "string" } } } } },
  { type: "function", function: { name: "run_command", description: "Run a shell command! Then wait.", parameters: { type: "object" } } },
  { type: "function", function: { name: "no_description_tool" } },
])

test("compactCatalog reuses cached tool text across fresh request objects", () => {
  const before = toolTextCacheSize()
  const first = compactCatalog(JSON.parse(TOOLS_JSON), "please run command ls", { fullSchemaCount: 1 })
  const afterFirst = toolTextCacheSize()
  const second = compactCatalog(JSON.parse(TOOLS_JSON), "please run command ls", { fullSchemaCount: 1 })
  expect(second).toBe(first)
  expect(afterFirst - before).toBeLessThanOrEqual(3)
  expect(toolTextCacheSize()).toBe(afterFirst)
  expect(first.split("\n")[0]).toBe('{"name":"run_command","description":"Run a shell command!","parameters":{"type":"object"}}')
  expect(first).toContain('{"name":"no_description_tool","description":""}')
})

test("tool text cache remains bounded at 1024 entries", () => {
  const tools = Array.from({ length: 1100 }, (_, i) => ({
    type: "function",
    function: { name: `tool_${i}`, description: `Tool number ${i}.` },
  }))
  compactCatalog(tools, "tool")
  expect(toolTextCacheSize()).toBeLessThanOrEqual(1024)
})
