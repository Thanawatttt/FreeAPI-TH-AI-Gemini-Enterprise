import { afterEach, expect, test } from "bun:test"
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { installPlugin } from "../bin/install.mjs"

const roots = []
function fixture() {
  const root = mkdtempSync(join(tmpdir(), "magpie-install-test-"))
  roots.push(root)
  const pluginDir = join(root, "canonical", "magpie-plugin")
  const staleDir = join(root, "old", "magpie-plugin")
  mkdirSync(pluginDir, { recursive: true })
  mkdirSync(staleDir, { recursive: true })
  writeFileSync(join(pluginDir, "package.json"), JSON.stringify({ name: "opencode-gemini-enterprise-auth" }))
  writeFileSync(join(staleDir, "package.json"), JSON.stringify({ name: "opencode-gemini-enterprise-auth" }))
  const configFile = join(root, "config", "plugins.json")
  mkdirSync(join(root, "config"), { recursive: true })
  writeFileSync(configFile, JSON.stringify({ plugins: [
    { spec: "@magpie-community/opencode-agy-tui-auth@latest", addedAt: "keep" },
    { spec: staleDir, addedAt: "old" },
  ], left: [{ package: "@magpie-community/agent-agy", at: 1 }] }, null, 2))
  return { root, pluginDir, staleDir, configFile }
}
afterEach(() => { while (roots.length) rmSync(roots.pop(), { recursive: true, force: true }) })

test("installer replaces only the same plugin, preserves config, and backs up before write", () => {
  const { pluginDir, staleDir, configFile } = fixture()
  installPlugin({ configFile, pluginDir, now: "2026-12-23T00:00:00.000Z" })
  const config = JSON.parse(readFileSync(configFile, "utf8"))
  expect(config.plugins).toEqual([
    { spec: "@magpie-community/opencode-agy-tui-auth@latest", addedAt: "keep" },
    { spec: pluginDir, addedAt: "2026-12-23T00:00:00.000Z" },
  ])
  expect(config.left).toEqual([{ package: "@magpie-community/agent-agy", at: 1 }])
  expect(JSON.parse(readFileSync(`${configFile}.bak`, "utf8")).plugins.some((entry) => entry.spec === staleDir)).toBe(true)
})

test("installer is idempotent and does not duplicate the canonical plugin", () => {
  const { pluginDir, configFile } = fixture()
  installPlugin({ configFile, pluginDir, now: "first" })
  installPlugin({ configFile, pluginDir, now: "second" })
  const config = JSON.parse(readFileSync(configFile, "utf8"))
  expect(config.plugins.filter((entry) => entry.spec === pluginDir)).toHaveLength(1)
  expect(config.plugins.find((entry) => entry.spec === pluginDir).addedAt).toBe("first")
})

test("installer creates config when none exists", () => {
  const root = mkdtempSync(join(tmpdir(), "magpie-install-empty-"))
  roots.push(root)
  const pluginDir = join(root, "plugin")
  mkdirSync(pluginDir)
  writeFileSync(join(pluginDir, "package.json"), JSON.stringify({ name: "opencode-gemini-enterprise-auth" }))
  const configFile = join(root, "config", "plugins.json")
  installPlugin({ configFile, pluginDir, now: "now" })
  expect(JSON.parse(readFileSync(configFile, "utf8")).plugins).toEqual([{ spec: pluginDir, addedAt: "now" }])
})
