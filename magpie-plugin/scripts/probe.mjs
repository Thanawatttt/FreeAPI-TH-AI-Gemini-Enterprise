// Phase 0 probe: measure Gemini Enterprise web-bridge limits. Read-only w.r.t. plugin code.
import { readFileSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { DiscoveryEngineClient } from "../src/discovery-engine.mjs"
import { authStateFromMagpie } from "../src/auth.mjs"

const raw = JSON.parse(readFileSync(homedir() + "/.config/magpie/plugin-auth.json", "utf8"))
const auth = authStateFromMagpie(raw["gemini-enterprise"] || Object.values(raw)[0])
const client = new DiscoveryEngineClient({ auth })
const sizes = (process.argv[2] || "10,30,60,100,200").split(",").map(Number)
const reps = Number(process.argv[3] || 2)
const filler = (n) => "The quick brown fox jumps over the lazy dog. ".repeat(Math.ceil(n / 45)).slice(0, n)

async function run(kb) {
  const codes = ["ALPHA" + Math.random().toString(36).slice(2, 6), "BRAVO" + Math.random().toString(36).slice(2, 6), "CHARLIE" + Math.random().toString(36).slice(2, 6)]
  const n = kb * 1000
  const prompt = `SECRET CODE 1: ${codes[0]}\n${filler(n / 2)}\nSECRET CODE 2: ${codes[1]}\n${filler(n / 2)}\nSECRET CODE 3: ${codes[2]}\n\nQuestion: list the three SECRET CODEs above, comma separated, nothing else.`
  const t0 = Date.now()
  let text = "", ttft = null, err = null
  try {
    for await (const c of client.sendStream("", prompt, { serverTools: false })) {
      if (ttft === null) ttft = Date.now() - t0
      text += c.text
    }
  } catch (e) { err = String(e.message || e).slice(0, 200) }
  const found = codes.filter((c) => text.includes(c)).length
  return { kb, ms: Date.now() - t0, ttft, empty: !text.trim(), found, err, reply: text.slice(0, 120) }
}

const results = []
for (const kb of sizes) for (let i = 0; i < reps; i++) {
  const r = await run(kb)
  results.push(r)
  console.log(JSON.stringify(r))
}
writeFileSync("/tmp/probe-results.json", JSON.stringify(results, null, 2))
