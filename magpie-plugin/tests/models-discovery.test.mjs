import { expect, test } from "bun:test"
import {
  GEMINI_ENTERPRISE_MODELS,
  buildMagpieModels,
  buildOpenAIModelsPayload,
  mergeModels,
  parseModelsFromPortalHtml,
  resolveModel,
} from "../src/models.mjs"
import { DiscoveryEngineClient } from "../src/discovery-engine.mjs"

const SAMPLE_HTML = `
<script>
  window.__DATA__ = "{\\"modelConfigs\\": {\\n  \\"gemini-4-hydrogen\\": \\"MODEL_ENABLED\\",\\n  \\"gemini-4-neon\\": \\"MODEL_ENABLED\\",\\n  \\"gemini-4-carbon\\": \\"MODEL_ENABLED\\",\\n  \\"gemini-4-argon\\": \\"MODEL_ENABLED\\",\\n  \\"gemini-3.8-flash\\": \\"MODEL_ENABLED\\",\\n  \\"gemini-3.7-flash\\": \\"MODEL_DISABLED\\",\\n  \\"claude-opus-5-5\\": \\"MODEL_DISABLED\\"\\n}}";
</script>
`

test("parseModelsFromPortalHtml extracts MODEL_ENABLED models from escaped HTML", () => {
  const models = parseModelsFromPortalHtml(SAMPLE_HTML)
  const ids = models.map((m) => m.id)
  expect(ids).toContain("gemini-4-hydrogen")
  expect(ids).toContain("gemini-4-neon")
  expect(ids).toContain("gemini-4-carbon")
  expect(ids).toContain("gemini-4-argon")
  expect(ids).toContain("gemini-3.8-flash")
  expect(ids).not.toContain("gemini-3.7-flash")
  expect(ids).not.toContain("claude-opus-5-5")
})

test("mergeModels preserves static metadata and adds new dynamic models with defaults", () => {
  const dynamic = parseModelsFromPortalHtml(SAMPLE_HTML)
  const merged = mergeModels(dynamic, GEMINI_ENTERPRISE_MODELS)
  const argon = merged.find((m) => m.id === "gemini-4-argon")
  expect(argon.displayName).toBe("Gemini 4 Argon")
  expect(argon.defaultThinkingLevel).toBe("high")

  const hydrogen = merged.find((m) => m.id === "gemini-4-hydrogen")
  expect(hydrogen).toBeDefined()
  expect(hydrogen.contextLimit).toBe(1048576)
  expect(hydrogen.thinkingLevels).toEqual(["low", "medium", "high", "max"])

  const resolved = resolveModel("gemini-enterprise/gemini-4-hydrogen", merged)
  expect(resolved.id).toBe("gemini-4-hydrogen")
})

test("buildOpenAIModelsPayload and buildMagpieModels use provided catalog", () => {
  const dynamic = parseModelsFromPortalHtml(SAMPLE_HTML)
  const merged = mergeModels(dynamic)
  const openai = buildOpenAIModelsPayload(merged)
  expect(openai.data.some((m) => m.id === "gemini-4-neon")).toBe(true)
  const magpie = buildMagpieModels(merged)
  expect(magpie["gemini-4-carbon"]).toBeDefined()
})

test("DiscoveryEngineClient.fetchAvailableModels caches results and falls back on error", async () => {
  let fetches = 0
  const client = new DiscoveryEngineClient({
    auth: { cookies: { __Host_C_OSES: "x" }, tenant_id: "t1", csesidx: "c1" },
    fetchImpl: async () => {
      fetches++
      return new Response(SAMPLE_HTML, { status: 200 })
    },
  })
  const first = await client.fetchAvailableModels()
  const second = await client.fetchAvailableModels()
  expect(fetches).toBe(1)
  expect(first.some((m) => m.id === "gemini-4-hydrogen")).toBe(true)
  expect(second.length).toBe(first.length)

  const failingClient = new DiscoveryEngineClient({
    auth: { cookies: {} },
    fetchImpl: async () => {
      throw new Error("network down")
    },
  })
  const fallback = await failingClient.fetchAvailableModels()
  expect(fallback).toEqual(GEMINI_ENTERPRISE_MODELS)
})
