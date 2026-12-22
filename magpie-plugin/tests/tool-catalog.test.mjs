import { expect, test } from "bun:test"
import { validateCall, compactCatalog } from "../src/tool-catalog.mjs"

const tools = [
  { type: "function", function: { name: "read_file", description: "Read a file. More.", parameters: { type: "object", required: ["Path"], properties: { Path: { type: "string" }, Limit: { type: "integer" } } } } },
  { type: "function", function: { name: "run_command", description: "Run shell", parameters: { type: "object", required: ["CommandLine"], properties: { CommandLine: { type: "string" } } } } },
]

test("validateCall accepts a valid call", () => {
  expect(validateCall("read_file", { Path: "/a" }, tools).ok).toBe(true)
})
test("validateCall rejects only unknown tools", () => {
  expect(validateCall("nope", {}, tools).error).toContain("Unknown tool")
})
test("validateCall is lenient: missing required passes through, names normalize, types coerce", () => {
  expect(validateCall("read_file", {}, tools).ok).toBe(true)
  const r = validateCall("Read-File", { Path: 5, Limit: "7" }, tools)
  expect(r.ok).toBe(true)
  expect(r.name).toBe("read_file")
  expect(r.args.Path).toBe("5")
  expect(r.args.Limit).toBe(7)
})
test("validateCall fills Antigravity metadata args", () => {
  const t = [{ type: "function", function: { name: "view_file", parameters: { type: "object", required: ["AbsolutePath", "toolSummary", "waitForPreviousTools"], properties: { AbsolutePath: { type: "string" }, toolSummary: { type: "string" }, waitForPreviousTools: { type: "boolean" } } } } }]
  const r = validateCall("view_file", { AbsolutePath: "/a" }, t)
  expect(r.args.toolSummary).toBeTruthy()
  expect(r.args.waitForPreviousTools).toBe(false)
  expect(r.args.AbsolutePath).toBe("/a")
})
test("compactCatalog ranks relevant tool first with full schema, keeps all names", () => {
  const out = compactCatalog(tools, "please run command ls", { fullSchemaCount: 1 })
  expect(out.indexOf("run_command")).toBeLessThan(out.indexOf("read_file"))
  expect(out).toContain("CommandLine")
  expect(out).toContain("read_file")
})
