#!/usr/bin/env node

import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const PACKAGE_NAME = "opencode-gemini-enterprise-auth"
const DEFAULT_PLUGIN_DIR = resolve(fileURLToPath(new URL("..", import.meta.url)))

function packageNameAt(path) {
  try {
    return JSON.parse(readFileSync(join(path, "package.json"), "utf8")).name
  } catch {
    return null
  }
}

function isThisPlugin(entry, pluginDir) {
  const spec = typeof entry === "string" ? entry : entry?.spec
  if (typeof spec !== "string") return false
  if (spec === PACKAGE_NAME || resolve(spec) === pluginDir) return true
  return packageNameAt(spec) === PACKAGE_NAME
}

/** Install this plugin into Magpie's plugins.json while preserving unrelated entries. */
export function installPlugin({
  configFile = join(homedir(), ".config", "magpie", "plugins.json"),
  pluginDir = DEFAULT_PLUGIN_DIR,
  now = new Date().toISOString(),
} = {}) {
  const absolutePluginDir = resolve(pluginDir)
  if (packageNameAt(absolutePluginDir) !== PACKAGE_NAME) {
    throw new Error(`Not a ${PACKAGE_NAME} plugin directory: ${absolutePluginDir}`)
  }
  mkdirSync(dirname(configFile), { recursive: true })

  let config = { plugins: [] }
  if (existsSync(configFile)) {
    config = JSON.parse(readFileSync(configFile, "utf8"))
    if (!config || typeof config !== "object" || Array.isArray(config)) throw new Error("Magpie plugins.json must contain a JSON object")
    if (!Array.isArray(config.plugins)) config.plugins = []
    copyFileSync(configFile, `${configFile}.bak`)
  }

  const current = config.plugins.find((entry) => {
    const spec = typeof entry === "string" ? entry : entry?.spec
    return typeof spec === "string" && resolve(spec) === absolutePluginDir
  })
  const replacement = current && typeof current === "object"
    ? { ...current, spec: absolutePluginDir }
    : { spec: absolutePluginDir, addedAt: now }
  let inserted = false
  const plugins = []
  for (const entry of config.plugins) {
    if (!isThisPlugin(entry, absolutePluginDir)) {
      plugins.push(entry)
    } else if (!inserted) {
      plugins.push(replacement)
      inserted = true
    }
  }
  if (!inserted) plugins.push(replacement)
  config.plugins = plugins

  const tempFile = `${configFile}.${process.pid}.tmp`
  try {
    writeFileSync(tempFile, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 })
    renameSync(tempFile, configFile)
  } catch (error) {
    try { unlinkSync(tempFile) } catch {}
    throw error
  }
  return { configFile, pluginDir: absolutePluginDir, backupFile: existsSync(`${configFile}.bak`) ? `${configFile}.bak` : null }
}

const invokedPath = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : ""
if (invokedPath === import.meta.url) {
  try {
    const result = installPlugin()
    console.log(`Installed ${PACKAGE_NAME} at ${result.pluginDir}`)
    console.log(`Magpie config: ${result.configFile}`)
    if (result.backupFile) console.log(`Backup: ${result.backupFile}`)
  } catch (error) {
    console.error(`Magpie plugin install failed: ${error?.message || error}`)
    process.exitCode = 1
  }
}
