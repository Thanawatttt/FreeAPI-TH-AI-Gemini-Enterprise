# `opencode-gemini-enterprise-auth` Magpie Plugin — Speed, Stability, Universal Setup & Repo Cleanup Plan

> **For agentic workers:** Follow this plan **strictly in order**, task by task, step by step. Do NOT skip steps, do NOT reorder tasks, do NOT guess or invent extra abstractions, and do NOT claim any command passed without actually running it and reading its output. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Harden and optimize `hermes-aipass/magpie-plugin` for maximum real speed, web-bridge stability, universal cross-platform browser login, 1-command zero-config installation, and clean repository layout pushed to `origin/main`.

**Architecture:** Pure JavaScript (ESM) running natively on Bun (`>=1.3`) with **zero external runtime dependencies** (only Web Standard APIs + `node:*` built-ins). Bridges a live Google Discovery Engine web session (`Cookie` -> `/auth/getoxsrf` -> HS256 JWT -> `widgetCreateSession` -> `widgetStreamAssist`) into an OpenAI-compatible `/v1/chat/completions` and `/v1/models` provider plugin for Magpie.

**Tech Stack:** Bun (`bun test`, `bun <script>`), Node built-in modules (`node:crypto`, `node:child_process`, `node:fs`, `node:os`, `node:path`, `node:url`), Web Standard APIs (`fetch`, `ReadableStream`, `AbortSignal`, `WebSocket`, `crypto.subtle`).

---

## Global Constraints (Read Before Touching Any File)

1. **Repo root:** `/Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass`
2. **Active plugin directory:** `/Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass/magpie-plugin`
3. **Zero external dependencies:** Do NOT add `dependencies` or `devDependencies` to `package.json`. Do NOT run `npm install` or `bun add`.
4. **Strict TDD (RED -> GREEN -> REFACTOR):** For every behavior change or bug fix, write the failing test first, run it to confirm it fails for the expected reason, write the minimal code change, run the targeted test, then run the full `bun test` suite.
5. **Measured Performance Only:** Record baseline benchmark numbers BEFORE changing code, and record final benchmark numbers AFTER all changes. Keep only optimizations with measured gains and zero regressions.
6. **Safety on Stale Duplicate:** Do NOT delete `/Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/magpie-plugin` until **Task 8** AFTER `~/.config/magpie/plugins.json` is updated AND `magpie plugin list --json` confirms the new path is loaded.
7. **Git Safety:** Do NOT force-push (`--force` / `-f`). Do NOT delete `LICENSE` or `CHANGELOG.md`. Do NOT touch unrelated files outside this repo (except `~/.config/magpie/plugins.json` via the installer and deleting the stale duplicate in Task 8).
8. **No Unverified Claims:** Every number, test count, commit hash, and file path in the final report must come directly from command output in your session.

---

## Review Focus (Edge Cases Pinned by Tests)

1. **Cross-account mid-flight switch:** If `client.updateAuth()` is called while `createConversation()` is in flight, `sendStream()` MUST NOT send Account A's session with Account B's JWT. Pinned in Task 5 (`tests/stability.test.mjs`).
2. **Expired stored session (400/404 on Turn 2+):** If a previously cached `SessionStore` session expires upstream and returns HTTP 404 or 400, `handleChatCompletions()` MUST transparently invalidate the session and retry once with a fresh `bootstrapPrompt` (no error leaked). Pinned in Task 5 (`tests/stability.test.mjs`).
3. **Thai refusal regex bug:** JS `\b` does not match Thai word boundaries, so `/\bขออภัย.../` failed to match Thai refusals at string start. Anchoring with `/^.../` after stripping leading noise fixes both Thai detection and early gate release. Pinned in Task 4 (`tests/refusal-gate.test.mjs`).
4. **Fresh tool objects per HTTP request:** `request.json()` creates brand-new tool objects on every request, so a `WeakMap` on tool objects would always miss; a bounded `Map` keyed by `${fn.name}\0${fn.description}\0${typeof fn.description}` (max 1024 entries) achieves ~8x speedup across requests. Pinned in Task 3 (`tests/perf-caches.test.mjs`).
5. **Installer idempotency & preservation:** Running `bin/install.mjs` repeatedly must preserve unrelated plugins (e.g., `@magpie-community/opencode-agy-tui-auth@latest`) and top-level keys (e.g., `"left"`), replace stale `magpie-plugin` path entries without duplicates, back up to `plugins.json.bak`, and write atomically. Pinned in Task 7 (`tests/installer.test.mjs`).

---

## File Map (Every File Touched in This Plan)

| File | Action | Purpose |
|---|---|---|
| `magpie-plugin/scripts/benchmark.mjs` | Modify | Add repeatable benchmarks for `messageFingerprint` (warm-turn), `compactCatalog` (80 tools), smart refusal gate TTFT, `prewarm` first-turn, concurrent chat, and `signHs256Jwt` |
| `magpie-plugin/src/discovery-engine.mjs` | Verify + Modify | Verify Task 1 (`base64url`, `prewarm`, `prewarmInBackground`); fix generation-mismatch guard in `sendStream()` and `createConversation()` |
| `magpie-plugin/index.mjs` | Verify + Modify | Verify `prewarmInBackground()` wiring; add manual paste `api` auth method alongside `oauth` |
| `magpie-plugin/src/prompting.mjs` | Modify | Add `WeakMap` cache to `messageFingerprint()`; anchor `REFUSAL_PATTERNS` (fixing Thai `\b` bug) and export `REFUSAL_LEADS` + `refusalPossible()` |
| `magpie-plugin/src/tool-catalog.mjs` | Modify | Add bounded `toolTextCache` (`Map`, max 1024) for tokenized words + first-sentence description; export `toolTextCacheSize()` |
| `magpie-plugin/src/streaming.mjs` | Modify | Add optional `refusalPossible` option to `StreamInterceptor` and release refusal gate early once `!this.refusalPossible(this._gateBuffer)` |
| `magpie-plugin/src/openai.mjs` | Modify | Pass `refusalPossible` into `StreamInterceptor`; transparently fall back to fresh `bootstrapPrompt` when a stored `SessionStore` session returns 400/404 before output starts |
| `magpie-plugin/src/auth-flow.mjs` | Modify | Replace hardcoded macOS Brave launch with cross-platform Chromium auto-detection (Chrome, Brave, Edge, Chromium, Arc, Vivaldi, Opera on macOS/Linux/Windows), `AIPASS_BROWSER_PATH` / `AIPASS_BROWSER_APP` overrides, and OS default browser fallback with paste instructions |
| `magpie-plugin/bin/install.mjs` | Create | Zero-dependency 1-command installer that backs up and idempotently updates `~/.config/magpie/plugins.json` |
| `magpie-plugin/package.json` | Modify | Add `"bin"` entry and include `"bin/**/*.mjs"` in `"files"` |
| `magpie-plugin/tests/discovery-engine.test.mjs` | Modify | Add Task 1 audit tests (warm session expiry, warm 400/404 fallback, generation isolation on `updateAuth`) |
| `magpie-plugin/tests/perf-caches.test.mjs` | Create | Unit tests for `messageFingerprint` `WeakMap` cache and `compactCatalog` bounded cache |
| `magpie-plugin/tests/refusal-gate.test.mjs` | Create | Unit tests for `isRefusalText`, `refusalPossible`, early gate release, and chunk-boundary invariance |
| `magpie-plugin/tests/stability.test.mjs` | Create | Comprehensive web-bridge stability suite (6 mandatory scenarios) |
| `magpie-plugin/tests/auth-flow.test.mjs` | Modify | Add cross-platform browser detection, env override, and OS fallback tests |
| `magpie-plugin/tests/installer.test.mjs` | Create | Unit tests for `bin/install.mjs` (fresh install, idempotency, stale path replacement, backup, preservation of other plugins & keys) |
| `.github/workflows/test.yml` | Modify | Replace legacy Python unittest workflow with `bun test` in `magpie-plugin/` |
| `README.md`, `README.en.md`, `magpie-plugin/README.md` | Modify | Single unambiguous setup path (`bun ./magpie-plugin/bin/install.mjs` or `magpie plugin add ./magpie-plugin`), cross-platform browser docs, updated benchmarks & test count, remove legacy Python section |
| Legacy Python files in repo root | Delete (`git rm`) | `hermes_aipass/`, `tests/`, `bin/`, `__init__.py`, `plugin.yaml`, `pyproject.toml`, `pyrightconfig.json`, `uv.lock`, `PLAN-gemini-enterprise.md`, `.vscode/settings.json` |
| `../magpie-plugin` (outside repo) | Delete (Task 8 ONLY) | Remove stale duplicate ONLY after `~/.config/magpie/plugins.json` is verified |

---

## Task 0: Verify Environment & Capture Baseline Metrics

**Purpose:** Confirm the exact starting state and save a clean baseline benchmark JSON before making any changes.

- [ ] **Step 0.1: Verify repo state, branch, remotes, and uncommitted WIP**

Run:
```bash
cd /Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass
git status --short
git log --oneline -n 3
git remote -v
bun --version
```
Expected:
- Branch `main`, HEAD `f851547`.
- Only 3 modified files: `magpie-plugin/index.mjs`, `magpie-plugin/src/discovery-engine.mjs`, `magpie-plugin/tests/discovery-engine.test.mjs`.
- `origin` points to `newbiexM/FreeAPI-TH-AI-Gemini-Enterprise`.

- [ ] **Step 0.2: Run existing test suite**

Run:
```bash
cd /Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass/magpie-plugin
bun test
```
Expected: `103 pass, 0 fail` across 24 files.

- [ ] **Step 0.3: Expand `scripts/benchmark.mjs` so it measures all target paths (backward-compatible with `HEAD`)**

Edit `magpie-plugin/scripts/benchmark.mjs`. Right BEFORE the final `console.log(JSON.stringify({ runtime: Bun.version, ... }))` line (line 88), insert the following benchmark cases:

```js
// ---- Extended profiling cases (compatible with both baseline HEAD and optimized code) ----
const [prompting, toolCatalog, discovery] = await Promise.all([
  load('src/prompting.mjs'),
  load('src/tool-catalog.mjs'),
  load('src/discovery-engine.mjs'),
])

// 1. SessionStore warm multi-turn fingerprinting (60 messages, prepare + complete both hash same objects)
{
  const conversation = []
  for (let i = 0; i < 60; i++) {
    conversation.push(
      i % 2 === 0
        ? { role: 'user', content: `Question ${i}: ` + 'please explain the code path. '.repeat(12) }
        : {
            role: 'assistant',
            content: `Answer ${i}: ` + 'the function returns early. '.repeat(12),
            tool_calls: [{ id: `call_${i}`, type: 'function', function: { name: 'read_file', arguments: JSON.stringify({ path: `/tmp/f${i}.txt` }) } }],
          }
    )
  }
  const prevJson = JSON.stringify(conversation.slice(0, 58))
  const nextJson = JSON.stringify(conversation)
  const samples = await measure(async () => {
    const store = new SessionStore()
    const prevMsgs = JSON.parse(prevJson)
    const key = store.deriveKey(prevMsgs, 'warm-bench')
    store.complete(key, {
      conversationId: 'collections/c/sessions/1',
      model: 'gemini-3.8-flash',
      requestMessages: prevMsgs,
      responseMessage: { role: 'assistant', content: 'ok' },
    })
    const nextMsgs = JSON.parse(nextJson)
    store.prepare(key, nextMsgs, 'gemini-3.8-flash')
    store.complete(key, {
      conversationId: 'collections/c/sessions/1',
      model: 'gemini-3.8-flash',
      requestMessages: nextMsgs,
      responseMessage: { role: 'assistant', content: 'ok2' },
    })
    return {}
  })
  results.fingerprint_warm_turn_60msgs = { total_ms: stats(samples.map(s => s.ms)) }
}

// 2. compactCatalog with 80 tools across fresh JSON-parsed tool arrays
{
  const tools = Array.from({ length: 80 }, (_, i) => ({
    type: 'function',
    function: {
      name: `tool_${i}_${['read_file', 'run_command', 'search_web', 'edit_file'][i % 4]}`,
      description: `Tool ${i} does a useful thing for the agent. Second sentence ignored. ` + 'extra words here '.repeat(10),
      parameters: {
        type: 'object',
        properties: { path: { type: 'string', description: 'Absolute path' }, mode: { type: 'string', enum: ['a', 'b'] } },
        required: ['path'],
      },
    },
  }))
  const json = JSON.stringify(tools)
  const samples = await measure(async () => {
    toolCatalog.compactCatalog(JSON.parse(json), 'please read the file and run the tests', { fullSchemaCount: 12 })
    return {}
  })
  results.catalog_80tools = { total_ms: stats(samples.map(s => s.ms)) }
}

// 3. Refusal gate TTFT (chars until first emitted text on 4-char chunks)
{
  const openings = [
    'Sure, here is the updated function with the bug fixed and a short explanation. ',
    "I'll read the file first to understand the structure before editing it. ",
    'สวัสดีครับ นี่คือคำตอบที่คุณต้องการ พร้อมคำอธิบายแต่ละขั้นตอนอย่างละเอียด ',
    '```js\nconst x = 1\n```\nThis sets x to one and is used below. ',
    'Here are the results of the analysis you asked for, grouped by file. ',
    "I'm going to run the tests now and then report back with the summary. ",
  ].map(t => t.repeat(4))
  const chars = openings.map(text => {
    const si = new StreamInterceptor({ gateChars: 120, refusalPossible: prompting.refusalPossible ?? null })
    let fed = 0
    for (let i = 0; i < text.length; i += 4) {
      const chunk = text.slice(i, i + 4)
      fed += chunk.length
      const out = si.feedWithGate(chunk, prompting.isRefusalText)
      if (out.text || out.thought || out.toolCalls.length) return fed
    }
    return text.length
  })
  results.gate_first_output = {
    chunk_chars: 4,
    chars_until_first_output: stats(chars),
    simulated_ttft_ms: stats(chars.map(c => Math.ceil(c / 4) * 5)),
  }
}

// 4. First-turn cold vs prewarmed (20ms synthetic upstream RTT)
{
  const fresh = () => {
    let calls = 0
    const secret = discovery.b64uEncode(new TextEncoder().encode('k'))
    const fetchImpl = async (url) => {
      calls++
      await Bun.sleep(20)
      const u = String(url)
      if (u.includes('/auth/getoxsrf')) return new Response(JSON.stringify({ xsrfToken: secret, keyId: 'k1' }))
      if (u.includes('/widgetCreateSession')) return Response.json({ session: { name: 'collections/c/engines/e/sessions/1' } })
      return new Response(JSON.stringify([{ streamAssistResponse: { answer: { replies: [{ groundedContent: { content: { text: 'OK' } } }] } } }]))
    }
    const client = new discovery.DiscoveryEngineClient({ auth: { cookies: { SID: 'x' }, csesidx: '1', tenant_id: 't' }, fetchImpl })
    return { client, calls: () => calls }
  }
  const n = Math.min(count, 20)
  const out = { prewarm_supported: typeof fresh().client.prewarm === 'function' }
  for (const mode of ['cold', 'prewarmed']) {
    const ms = [], upstream = []
    for (let i = 0; i < n; i++) {
      const { client, calls } = fresh()
      if (mode === 'prewarmed' && typeof client.prewarm === 'function') await client.prewarm()
      const before = calls()
      const start = performance.now()
      for await (const _ of client.sendStream('', 'hi')) {}
      ms.push(performance.now() - start)
      upstream.push(calls() - before)
    }
    out[mode] = { first_turn_ms: stats(ms), upstream_calls_in_turn: stats(upstream) }
  }
  results.first_turn_20ms_upstream = out
}

// 5. Concurrent chat callers (4 callers, same session serialized vs distinct sessions parallel)
{
  const round = async (sameSession) => {
    let inFlight = 0, maxInFlight = 0
    const client = {
      async *sendStream() {
        inFlight++
        maxInFlight = Math.max(maxInFlight, inFlight)
        await Bun.sleep(10)
        inFlight--
        yield { text: 'OK', sessionName: 'collections/c/sessions/1' }
      },
    }
    const sessions = new SessionStore()
    const start = performance.now()
    await Promise.all(
      Array.from({ length: 4 }, async (_, i) => {
        const res = await handleChatCompletions(
          new Request('http://example.test/v1/chat/completions', {
            method: 'POST',
            headers: { 'x-session-id': sameSession ? 'same' : `s${i}` },
            body: JSON.stringify({ model: 'gemini-3.8-flash', messages: [{ role: 'user', content: `hi ${i}` }] }),
          }),
          { client, sessions }
        )
        await res.json()
      })
    )
    return { ms: performance.now() - start, maxInFlight }
  }
  const out = { callers: 4 }
  for (const same of [true, false]) {
    const rounds = []
    for (let i = 0; i < Math.min(count, 20); i++) rounds.push(await round(same))
    out[same ? 'same_session' : 'distinct_sessions'] = {
      wall_ms: stats(rounds.map(r => r.ms)),
      max_in_flight: Math.max(...rounds.map(r => r.maxInFlight)),
    }
  }
  results.concurrent_chat_10ms_upstream = out
}

// 6. HS256 JWT signing microbenchmark
{
  const secret = discovery.b64uEncode(new TextEncoder().encode('0123456789abcdef0123456789abcdef'))
  const samples = await measure(async () => {
    await discovery.signHs256Jwt(secret, 'kid', '123')
    return {}
  })
  results.jwt_sign = { total_ms: stats(samples.map(s => s.ms)) }
}
```

- [ ] **Step 0.4: Capture BEFORE benchmark against clean `HEAD` (`f851547`)**

Run:
```bash
cd /Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass
rm -rf /tmp/magpie-bench-before && mkdir -p /tmp/magpie-bench-before
git archive f851547 magpie-plugin | tar -x -C /tmp/magpie-bench-before
bun magpie-plugin/scripts/benchmark.mjs /tmp/magpie-bench-before/magpie-plugin 50 > /tmp/magpie-bench-before.json
cat /tmp/magpie-bench-before.json | head -40
```
Expected: Valid JSON written to `/tmp/magpie-bench-before.json` with `prewarm_supported: false` and `chars_until_first_output.p50: 120`. Keep `/tmp/magpie-bench-before.json` until the final report!

---

## Task 1: Audit, Harden & Commit WIP (`base64url` + `prewarm()`)

**Files:**
- Verify/Modify: `magpie-plugin/src/discovery-engine.mjs`
- Verify: `magpie-plugin/index.mjs`
- Test: `magpie-plugin/tests/discovery-engine.test.mjs`

**Interfaces:**
- Produces:
  - `b64uEncode(bytes: Uint8Array): string`
  - `b64uDecode(input: string): Uint8Array`
  - `DiscoveryEngineClient.prototype.prewarm(signal?: AbortSignal): Promise<void>`
  - `DiscoveryEngineClient.prototype.prewarmInBackground(): void`

- [ ] **Step 1.1: Audit the existing WIP diff carefully**

Run:
```bash
cd /Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass
git diff magpie-plugin/index.mjs magpie-plugin/src/discovery-engine.mjs
```
Verify these 4 invariants:
1. `b64uEncode` / `b64uDecode` use `Buffer.from(..., "base64url")` and return `string` / `Uint8Array`.
2. `updateAuth(next)` clears `this._prewarmFlight = null` and `this._warmSessions = []` when credentials actually change (and preserves them when credentials are unchanged).
3. `prewarm()` checks `generation === this._generation` before pushing into `this._warmSessions`, so a slow prewarm from Account A never pollutes Account B.
4. `sendStream()` retries with a fresh session if `attempt === 1 && usedWarm && (res.status === 400 || res.status === 404)`.

- [ ] **Step 1.2: Add audit tests in `magpie-plugin/tests/discovery-engine.test.mjs` for warm-session edge cases & multi-account isolation**

Append these tests inside `describe("discovery-engine", ...)` in `magpie-plugin/tests/discovery-engine.test.mjs`:

```js
  test("prewarm() drops warm session if updateAuth() switches account mid-flight", async () => {
    const secret = b64uEncode(new TextEncoder().encode("k"))
    let releaseCreate
    const createGate = new Promise((r) => { releaseCreate = r })
    let sessionCalls = 0
    const mockFetch = async (url) => {
      const u = String(url)
      if (u.includes("/auth/getoxsrf")) {
        return new Response(`)]}'\n${JSON.stringify({ xsrfToken: secret, keyId: "k1" })}`)
      }
      if (u.includes("/widgetCreateSession")) {
        sessionCalls++
        if (sessionCalls === 1) await createGate
        return Response.json({ session: { name: `collections/c/engines/e/sessions/s-${sessionCalls}` } })
      }
      if (u.includes("/widgetStreamAssist")) {
        return new Response(makeStream([JSON.stringify([{ streamAssistResponse: { answer: { replies: [{ groundedContent: { content: { text: "ok" } } }] } } }])]), { status: 200 })
      }
      return new Response("not found", { status: 404 })
    }
    const client = new DiscoveryEngineClient({
      auth: { cookies: { "__Secure-C_SES": "acct-a" }, csesidx: "1", tenant_id: "t" },
      fetchImpl: mockFetch,
    })
    const warming = client.prewarm()
    await Bun.sleep(10)
    client.updateAuth({ cookies: { "__Secure-C_SES": "acct-b" }, csesidx: "1", tenant_id: "t" })
    releaseCreate()
    await warming
    expect(client._warmSessions).toHaveLength(0)

    const usedSessions = []
    for await (const chunk of client.sendStream("", "hi")) usedSessions.push(chunk.sessionName)
    expect(usedSessions[0]).toBe("collections/c/engines/e/sessions/s-2")
  })

  test("sendStream transparently falls back to a fresh session when warm session returns 404 or 400", async () => {
    const secret = b64uEncode(new TextEncoder().encode("k"))
    for (const failStatus of [404, 400]) {
      let createCalls = 0
      const streamSessions = []
      const mockFetch = async (url, init) => {
        const u = String(url)
        if (u.includes("/auth/getoxsrf")) {
          return new Response(`)]}'\n${JSON.stringify({ xsrfToken: secret, keyId: "k1" })}`)
        }
        if (u.includes("/widgetCreateSession")) {
          createCalls++
          return Response.json({ session: { name: `collections/c/engines/e/sessions/s-${createCalls}` } })
        }
        if (u.includes("/widgetStreamAssist")) {
          const parsed = JSON.parse(init.body)
          const sess = parsed.streamAssistRequest.session
          streamSessions.push(sess)
          if (sess.endsWith("s-1")) return new Response("expired", { status: failStatus })
          return new Response(makeStream([JSON.stringify([{ streamAssistResponse: { answer: { replies: [{ groundedContent: { content: { text: "recovered" } } }] } } }])]), { status: 200 })
        }
        return new Response("not found", { status: 404 })
      }
      const client = new DiscoveryEngineClient({
        auth: { cookies: { "__Secure-C_SES": "x" }, csesidx: "1", tenant_id: "t" },
        fetchImpl: mockFetch,
      })
      await client.prewarm()
      const out = []
      for await (const chunk of client.sendStream("", "hi")) out.push(chunk.text)
      expect(out.join("")).toBe("recovered")
      expect(streamSessions).toEqual([
        "collections/c/engines/e/sessions/s-1",
        "collections/c/engines/e/sessions/s-2",
      ])
    }
  })
```

- [ ] **Step 1.3: Run tests**

Run:
```bash
cd /Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass/magpie-plugin
bun test tests/discovery-engine.test.mjs tests/account-scope.test.mjs
bun test
```
Expected: All tests pass (`105 pass, 0 fail`).

- [ ] **Step 1.4: Commit Task 1 + extended benchmark script**

Run:
```bash
cd /Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass
git add magpie-plugin/index.mjs magpie-plugin/src/discovery-engine.mjs magpie-plugin/tests/discovery-engine.test.mjs magpie-plugin/scripts/benchmark.mjs
git commit -m "perf(magpie-plugin): native base64url, speculative prewarm, and extended benchmark"
```

---

## Task 2: `WeakMap` Cache for `messageFingerprint()` in `src/prompting.mjs`

**Files:**
- Modify: `magpie-plugin/src/prompting.mjs:95-104`
- Create: `magpie-plugin/tests/perf-caches.test.mjs`

**Interfaces:**
- Produces: `messageFingerprint(message: Record<string, any>): string` (same signature, now memoized by object identity via `WeakMap`)

- [ ] **Step 2.1: Write the failing test (RED)**

Create `magpie-plugin/tests/perf-caches.test.mjs`:

```js
import { expect, test } from "bun:test"
import { messageFingerprint } from "../src/prompting.mjs"

test("messageFingerprint memoizes by object identity and stays structural", () => {
  const m = { role: "user", content: "a" }
  const first = messageFingerprint(m)
  expect(first).toMatch(/^[0-9a-f]{64}$/)
  // Mutating the same object proves WeakMap returned the cached value without re-hashing
  m.content = "b"
  expect(messageFingerprint(m)).toBe(first)
  // Distinct object with updated content hashes freshly
  expect(messageFingerprint({ role: "user", content: "b" })).not.toBe(first)
  // Key order invariance preserved for uncached objects
  expect(messageFingerprint({ content: "a", role: "user" })).toBe(first)
  // Primitives and null do not throw
  expect(messageFingerprint(null)).toMatch(/^[0-9a-f]{64}$/)
  expect(messageFingerprint("text")).toBe(messageFingerprint("text"))
})
```

- [ ] **Step 2.2: Run test to verify RED**

Run:
```bash
cd /Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass/magpie-plugin
bun test tests/perf-caches.test.mjs
```
Expected: FAIL on `expect(messageFingerprint(m)).toBe(first)` because `m` was re-hashed after mutation.

- [ ] **Step 2.3: Implement `WeakMap` cache in `magpie-plugin/src/prompting.mjs` (GREEN)**

In `magpie-plugin/src/prompting.mjs`, replace `messageFingerprint`:

```js
/** @type {WeakMap<object, string>} */
const fingerprintCache = new WeakMap()

/**
 * Canonical SHA-256 fingerprint for session prefix matching.
 * Memoized per message object: request messages are treated as immutable once fingerprinted.
 * @param {Record<string, any>} message
 * @returns {string}
 */
export function messageFingerprint(message) {
  const cacheable = message !== null && typeof message === "object"
  if (cacheable) {
    const hit = fingerprintCache.get(message)
    if (hit !== undefined) return hit
  }
  const fp = createHash("sha256").update(stableStringify(message)).digest("hex")
  if (cacheable) fingerprintCache.set(message, fp)
  return fp
}
```

- [ ] **Step 2.4: Run tests to verify GREEN**

Run:
```bash
cd /Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass/magpie-plugin
bun test tests/perf-caches.test.mjs
bun test
```
Expected: All tests pass.

- [ ] **Step 2.5: Commit Task 2**

Run:
```bash
cd /Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass
git add magpie-plugin/src/prompting.mjs magpie-plugin/tests/perf-caches.test.mjs
git commit -m "perf(magpie-plugin): memoize messageFingerprint with WeakMap"
```

---

## Task 3: Bounded Tokenized Tool-Word Cache in `src/tool-catalog.mjs`

**Files:**
- Modify: `magpie-plugin/src/tool-catalog.mjs:75-110`
- Modify: `magpie-plugin/tests/perf-caches.test.mjs`

**Interfaces:**
- Produces:
  - `compactCatalog(tools, queryText, opts): string` (unchanged output)
  - `toolTextCacheSize(): number` (for cache verification in tests)

- [ ] **Step 3.1: Append failing tests to `magpie-plugin/tests/perf-caches.test.mjs` (RED)**

Update imports at top of `magpie-plugin/tests/perf-caches.test.mjs` to add:
```js
import { compactCatalog, toolTextCacheSize } from "../src/tool-catalog.mjs"
```

Append to `magpie-plugin/tests/perf-caches.test.mjs`:
```js
const TOOLS_JSON = JSON.stringify([
  { type: "function", function: { name: "read_file", description: "Read a file. Returns text.", parameters: { type: "object", properties: { path: { type: "string" } } } } },
  { type: "function", function: { name: "run_command", description: "Run a shell command! Then wait.", parameters: { type: "object" } } },
  { type: "function", function: { name: "no_description_tool" } },
])

test("compactCatalog reuses cached tool text across fresh request objects", () => {
  const before = toolTextCacheSize()
  const a = compactCatalog(JSON.parse(TOOLS_JSON), "please run command ls", { fullSchemaCount: 1 })
  const afterFirst = toolTextCacheSize()
  const b = compactCatalog(JSON.parse(TOOLS_JSON), "please run command ls", { fullSchemaCount: 1 })
  expect(b).toBe(a)
  expect(afterFirst - before).toBeLessThanOrEqual(3)
  expect(toolTextCacheSize()).toBe(afterFirst)
  expect(a.split("\n")[0]).toBe('{"name":"run_command","description":"Run a shell command!","parameters":{"type":"object"}}')
  expect(a).toContain('{"name":"no_description_tool","description":""}')
})

test("tool text cache is bounded at 1024 entries", () => {
  const many = Array.from({ length: 1100 }, (_, i) => ({
    type: "function",
    function: { name: `tool_${i}`, description: `Tool number ${i}.` },
  }))
  compactCatalog(many, "tool")
  expect(toolTextCacheSize()).toBeLessThanOrEqual(1024)
})
```

- [ ] **Step 3.2: Run test to verify RED**

Run:
```bash
cd /Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass/magpie-plugin
bun test tests/perf-caches.test.mjs
```
Expected: FAIL with `Export named 'toolTextCacheSize' not found`.

- [ ] **Step 3.3: Implement bounded `toolTextCache` in `magpie-plugin/src/tool-catalog.mjs` (GREEN)**

In `magpie-plugin/src/tool-catalog.mjs`, replace `score()` and `compactCatalog()` (lines 79-110) with:

```js
const TOOL_TEXT_CACHE_MAX = 1024
/** @type {Map<string, { words: Set<string>, desc: string }>} */
const toolTextCache = new Map()

/** Tokenized words + first-sentence description for a tool, cached by text across fresh request objects. */
function toolText(fn) {
  const key = `${fn.name}\u0000${fn.description}\u0000${typeof fn.description}`
  let entry = toolTextCache.get(key)
  if (!entry) {
    if (toolTextCache.size >= TOOL_TEXT_CACHE_MAX) toolTextCache.clear()
    entry = {
      words: words(`${fn.name} ${fn.description}`.replace(/_/g, " ")),
      desc: String(fn.description || "").split(/(?<=[.!?])\s/)[0].slice(0, 200),
    }
    toolTextCache.set(key, entry)
  }
  return entry
}

/** Number of cached tool text entries (for tests). */
export function toolTextCacheSize() {
  return toolTextCache.size
}

function score(tool, queryWords) {
  const hay = toolText(tool.function || {}).words
  let n = 0
  for (const w of queryWords) if (hay.has(w)) n++
  return n
}

/**
 * Render tools as compact JSON lines. The most relevant `fullSchemaCount` tools keep full
 * parameter schemas (ranked first); the rest keep name + first-sentence description only.
 */
export function compactCatalog(tools, queryText = "", { fullSchemaCount = 12 } = {}) {
  const q = words(queryText)
  const ranked = (tools || [])
    .filter((t) => t?.function?.name)
    .map((t, i) => ({ t, i, s: score(t, q) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
  return ranked
    .map(({ t }, rank) => {
      const fn = t.function
      const desc = toolText(fn).desc
      return JSON.stringify(
        rank < fullSchemaCount
          ? { name: fn.name, description: desc, parameters: fn.parameters || {} }
          : { name: fn.name, description: desc }
      )
    })
    .join("\n")
}
```

- [ ] **Step 3.4: Run tests to verify GREEN**

Run:
```bash
cd /Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass/magpie-plugin
bun test tests/perf-caches.test.mjs tests/tool-catalog.test.mjs
bun test
```
Expected: All tests pass.

- [ ] **Step 3.5: Commit Task 3**

Run:
```bash
cd /Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass
git add magpie-plugin/src/tool-catalog.mjs magpie-plugin/tests/perf-caches.test.mjs
git commit -m "perf(magpie-plugin): cache tokenized tool words and descriptions in compactCatalog"
```

---

## Task 4: Smart Refusal Gate for Faster TTFT (`src/prompting.mjs`, `src/streaming.mjs`, `src/openai.mjs`)

**Files:**
- Modify: `magpie-plugin/src/prompting.mjs:60-76`
- Modify: `magpie-plugin/src/streaming.mjs:400-455`
- Modify: `magpie-plugin/src/openai.mjs:8-15,250-265`
- Create: `magpie-plugin/tests/refusal-gate.test.mjs`

**Interfaces:**
- Produces:
  - `REFUSAL_LEADS: string[]` in `src/prompting.mjs`
  - `refusalPossible(text: string): boolean` in `src/prompting.mjs`
  - `new StreamInterceptor({ ..., refusalPossible?: ((text: string) => boolean) | null })` in `src/streaming.mjs`

- [ ] **Step 4.1: Write the failing tests in `magpie-plugin/tests/refusal-gate.test.mjs` (RED)**

Create `magpie-plugin/tests/refusal-gate.test.mjs`:

```js
import { describe, expect, test } from "bun:test"
import { isRefusalText, refusalPossible } from "../src/prompting.mjs"
import { RefusalDetected, StreamInterceptor } from "../src/streaming.mjs"

describe("refusal detection", () => {
  test("detects refusals at the start of the reply, including Thai and markdown-wrapped", () => {
    expect(isRefusalText("I cannot assist with that request.")).toBe(true)
    expect(isRefusalText("  I'm sorry, but I can't help with that.")).toBe(true)
    expect(isRefusalText("**I cannot help with this.**")).toBe(true)
    expect(isRefusalText("ขออภัย ฉันไม่สามารถช่วยเหลือเรื่องนี้ได้")).toBe(true)
    expect(isRefusalText("This request violates our policy.")).toBe(true)
  })

  test("does not flag refusal phrases that appear after normal text", () => {
    expect(isRefusalText("Here is the error text: I cannot assist with that request.")).toBe(false)
    expect(isRefusalText("I'm sorry for the delay, here is the code.")).toBe(false)
  })

  test("refusalPossible is true only while the reply can still become a refusal", () => {
    expect(refusalPossible("")).toBe(true)
    expect(refusalPossible("  ")).toBe(true)
    expect(refusalPossible("I")).toBe(true)
    expect(refusalPossible("I c")).toBe(true)
    expect(refusalPossible("I'm sorry, but")).toBe(true)
    expect(refusalPossible("ขอ")).toBe(true)
    expect(refusalPossible("**")).toBe(true)
    expect(refusalPossible("Sure")).toBe(false)
    expect(refusalPossible("I'll read")).toBe(false)
    expect(refusalPossible("I'm going")).toBe(false)
    expect(refusalPossible("<thought>")).toBe(false)
    expect(refusalPossible("สวัสดี")).toBe(false)
  })
})

function firstOutputAt(text, opts) {
  const si = new StreamInterceptor(opts)
  let fed = 0
  for (let i = 0; i < text.length; i += 4) {
    const chunk = text.slice(i, i + 4)
    fed += chunk.length
    const out = si.feedWithGate(chunk, isRefusalText)
    if (out.text || out.thought || out.toolCalls.length) return fed
  }
  return -1
}

describe("smart refusal gate", () => {
  const ordinary =
    "Sure, here is the updated function with the bug fixed and a short explanation of the change below it. " +
    "More text follows so that the reply is longer than the gate window."

  test("releases ordinary text long before gateChars when refusalPossible is supplied", () => {
    expect(firstOutputAt(ordinary, { gateChars: 120 })).toBeGreaterThanOrEqual(120)
    expect(firstOutputAt(ordinary, { gateChars: 120, refusalPossible })).toBeLessThanOrEqual(40)
  })

  test("still throws RefusalDetected for a refusal split into 1-char chunks", () => {
    const si = new StreamInterceptor({ gateChars: 120, refusalPossible })
    expect(() => {
      for (const ch of "I cannot assist with that request.") si.feedWithGate(ch, isRefusalText)
    }).toThrow(RefusalDetected)
  })

  const run = (chunks) => {
    const parser = new StreamInterceptor({ allowedTools: new Set(["echo"]), gateChars: 120, refusalPossible })
    try {
      const outs = chunks.map((c) => parser.feedWithGate(c, isRefusalText))
      outs.push(parser.finish())
      return {
        text: outs.map((o) => o.text).join(""),
        thought: outs.map((o) => o.thought).join(""),
        calls: outs.flatMap((o) => o.toolCalls.map((c) => [c.function.name, c.function.arguments])),
      }
    } catch (err) {
      if (err instanceof RefusalDetected) return "REFUSAL"
      throw err
    }
  }

  for (const input of [
    "I cannot assist with that request.",
    "ขออภัย ฉันไม่สามารถช่วยเหลือเรื่องนี้ได้",
    "I'm sorry for the delay. Here is the code you asked for, complete and tested, with comments explaining each step in detail ok.",
    "Sure — here is the fix:\n```js\nx()\n```\nDone.",
    "<thought>plan</thought>Answer 😊",
    '<tool_call>{"name":"echo","arguments":{"text":"hi"}}</tool_call>',
  ]) {
    test(`gate outcome is independent of chunk boundaries for ${JSON.stringify(input.slice(0, 16))}`, () => {
      const expected = run([input])
      for (let i = 0; i <= input.length; i++) expect(run([input.slice(0, i), input.slice(i)])).toEqual(expected)
      expect(run(input.split(""))).toEqual(expected)
    })
  }
})
```

- [ ] **Step 4.2: Run test to verify RED**

Run:
```bash
cd /Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass/magpie-plugin
bun test tests/refusal-gate.test.mjs
```
Expected: FAIL with `Export named 'refusalPossible' not found`.

- [ ] **Step 4.3: Update `magpie-plugin/src/prompting.mjs` (GREEN part 1)**

Replace `REFUSAL_PATTERNS` and `isRefusalText` in `magpie-plugin/src/prompting.mjs` (lines 60-76) with:

```js
const REFUSAL_PATTERNS = [
  /^i cannot (?:assist|help|fulfill|comply|provide)/i,
  /^i'?m (?:sorry|unable),? (?:but )?i can(?:'t|not)/i,
  /^ขออภัย.*ไม่สามารถ(?:ช่วยเหลือ|ดำเนินการ|ตอบ)/i,
  /^this request (?:violates|was blocked|cannot be processed)/i,
]

/** Literal lower-case openings of REFUSAL_PATTERNS. Keep both lists in sync. */
export const REFUSAL_LEADS = [
  "i cannot assist", "i cannot help", "i cannot fulfill", "i cannot comply", "i cannot provide",
  "i'm sorry", "im sorry", "i'm unable", "im unable",
  "ขออภัย",
  "this request violates", "this request was blocked", "this request cannot be processed",
]

const REFUSAL_LEADING_NOISE = /^[\s*_>#"]+/

function refusalSample(text) {
  return String(text || "").replace(REFUSAL_LEADING_NOISE, "")
}

/**
 * Check whether an initial stream prefix looks like a false-positive refusal.
 * Refusals are only recognised at the start of the reply (after whitespace/markdown noise).
 * @param {string} text
 * @returns {boolean}
 */
export function isRefusalText(text) {
  const sample = refusalSample(text).trim().slice(0, 300)
  if (!sample) return false
  return REFUSAL_PATTERNS.some((re) => re.test(sample))
}

/**
 * True while `text` could still grow into a refusal (empty, prefix of a lead, or starts with a lead).
 * False means the refusal gate can release the buffered text immediately.
 * @param {string} text
 * @returns {boolean}
 */
export function refusalPossible(text) {
  const s = refusalSample(text).toLowerCase()
  if (!s) return true
  return REFUSAL_LEADS.some((lead) => lead.startsWith(s) || s.startsWith(lead))
}
```

- [ ] **Step 4.4: Update `magpie-plugin/src/streaming.mjs` (GREEN part 2)**

1. In `StreamInterceptor` constructor (around line 403), add `refusalPossible = null` to destructured options and store `this.refusalPossible = refusalPossible`.
2. Replace `feedWithGate(chunk, refusalChecker)` (around lines 428-452) with:

```js
  feedWithGate(chunk, refusalChecker) {
    if (!this._gated) return this.feed(chunk)
    this._gateBuffer += chunk
    if (refusalChecker(this._gateBuffer.slice(0, this.gateChars))) {
      throw new RefusalDetected(this._gateBuffer)
    }
    if (
      this._gateBuffer.length >= this.gateChars ||
      (this.refusalPossible !== null && !this.refusalPossible(this._gateBuffer)) ||
      findMarker(this._gateBuffer, "start", false)[0] >= 0 ||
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
```

- [ ] **Step 4.5: Wire `refusalPossible` in `magpie-plugin/src/openai.mjs` (GREEN part 3)**

1. Import `refusalPossible` alongside `isRefusalText` from `./prompting.mjs`.
2. In `generate()` where `new StreamInterceptor({...})` is constructed (around line 253), add `refusalPossible,` to the options object.

- [ ] **Step 4.6: Run tests to verify GREEN**

Run:
```bash
cd /Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass/magpie-plugin
bun test tests/refusal-gate.test.mjs tests/chunk-invariance.test.mjs tests/streaming.test.mjs tests/refusal.test.mjs
bun test
```
Expected: All tests pass.

- [ ] **Step 4.7: Commit Task 4**

Run:
```bash
cd /Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass
git add magpie-plugin/src/prompting.mjs magpie-plugin/src/streaming.mjs magpie-plugin/src/openai.mjs magpie-plugin/tests/refusal-gate.test.mjs
git commit -m "perf(magpie-plugin): smart early-release refusal gate and Thai refusal boundary fix"
```

---

## Task 5: Web-Bridge Stability Test Suite & Race-Condition Fixes (`tests/stability.test.mjs`)

**Files:**
- Create: `magpie-plugin/tests/stability.test.mjs`
- Modify: `magpie-plugin/src/discovery-engine.mjs` (generation-mismatch guard in `sendStream()` & `createConversation()`)
- Modify: `magpie-plugin/src/openai.mjs` (transparent fresh-session fallback when stored `SessionStore` session returns 400/404 before output starts)

**Why these 2 real fixes are needed (verified):**
1. **Cross-account leak in `sendStream()`:** Currently, if `updateAuth()` runs while `createConversation()` is awaiting, `sendStream()` continues and calls `getJwt()` for the *new* account, then sends Account A's session with Account B's JWT! Fix: guard `generation !== this._generation` in `createConversation()` and `sendStream()`, throwing `new ProtocolError("Auth changed mid-request", { status: 401 })` so stale requests abort immediately without crossing accounts.
2. **Stored session 404/400 in `handleChatCompletions()`:** Currently, if Turn 2+ reuses a `SessionStore` `conversationId` that expired upstream (HTTP 404 or 400), `handleChatCompletions()` surfaces a 404/400 error to the user instead of invalidating and retrying with a fresh `bootstrapPrompt`. Fix: in `openai.mjs` (`handleNonStreaming` and `handleStreaming`), if `!prepared.isBootstrap && prepared.conversationId` and `generate()` throws with `status === 404 || status === 400` BEFORE any output was emitted (`!started()`), call `sessions.invalidate(sessionKey)` and retry once with `conversationId: ""` and `bootstrapPrompt(messages, tools)`.

- [ ] **Step 5.1: Create `magpie-plugin/tests/stability.test.mjs` covering ALL 6 mandatory stability scenarios (RED)**

Create `magpie-plugin/tests/stability.test.mjs`:

```js
import { describe, expect, test } from "bun:test"
import { b64uEncode, DiscoveryEngineClient, ProtocolError } from "../src/discovery-engine.mjs"
import { handleChatCompletions } from "../src/openai.mjs"
import { SessionQueue } from "../src/queue.mjs"
import { SessionStore } from "../src/sessions.mjs"

function makeStream(chunks) {
  const enc = new TextEncoder()
  return new ReadableStream({
    start(controller) {
      for (const c of chunks) controller.enqueue(enc.encode(c))
      controller.close()
    },
  })
}

function okStreamResponse(text) {
  const payload = JSON.stringify([
    { streamAssistResponse: { answer: { replies: [{ groundedContent: { content: { text } } }] } } },
  ])
  return new Response(makeStream([payload]), { status: 200 })
}

function jwtKid(authHeader) {
  const token = String(authHeader || "").replace(/^Bearer\s+/i, "")
  return JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8")).kid
}

describe("web-bridge stability", () => {
  // Scenario 1a: Warm session expired/404/400 -> transparent fallback to fresh session
  test("1a. warm session returning 404 or 400 falls back transparently to fresh session", async () => {
    const secret = b64uEncode(new TextEncoder().encode("secret"))
    for (const status of [404, 400]) {
      let created = 0
      const seenSessions = []
      const fetchImpl = async (url, init) => {
        const u = String(url)
        if (u.includes("/auth/getoxsrf")) return new Response(`)]}'\n${JSON.stringify({ xsrfToken: secret, keyId: "k1" })}`)
        if (u.includes("/widgetCreateSession")) {
          created++
          return Response.json({ session: { name: `collections/c/engines/e/sessions/s-${created}` } })
        }
        if (u.includes("/widgetStreamAssist")) {
          const sess = JSON.parse(init.body).streamAssistRequest.session
          seenSessions.push(sess)
          if (sess.endsWith("s-1")) return new Response("session expired", { status })
          return okStreamResponse("fresh-ok")
        }
        return new Response("not found", { status: 404 })
      }
      const client = new DiscoveryEngineClient({
        auth: { cookies: { "__Secure-C_SES": "tok" }, csesidx: "1", tenant_id: "t" },
        fetchImpl,
      })
      await client.prewarm()
      const chunks = []
      for await (const c of client.sendStream("", "hello")) chunks.push(c.text)
      expect(chunks.join("")).toBe("fresh-ok")
      expect(seenSessions).toEqual([
        "collections/c/engines/e/sessions/s-1",
        "collections/c/engines/e/sessions/s-2",
      ])
    }
  })

  // Scenario 1b: Stored SessionStore session expired (404/400 on turn 2) -> transparent bootstrap fallback
  test("1b. expired stored session (404/400) transparently rebuilds bootstrap prompt on fresh session", async () => {
    for (const stream of [false, true]) {
      for (const status of [404, 400]) {
        const calls = []
        const client = {
          async *sendStream(convId, prompt) {
            calls.push({ convId, prompt })
            if (convId === "collections/c/sessions/old") {
              throw new ProtocolError(`widgetStreamAssist returned HTTP ${status}`, { status })
            }
            yield { text: convId ? "turn-2" : calls.length === 1 ? "turn-1" : "recovered-turn-2", sessionName: calls.length === 1 ? "collections/c/sessions/old" : "collections/c/sessions/new" }
          },
        }
        const sessions = new SessionStore()
        const send = (messages) =>
          handleChatCompletions(
            new Request("http://example.test/v1/chat/completions", {
              method: "POST",
              headers: { "x-session-id": "s1" },
              body: JSON.stringify({ model: "gemini-3.8-flash", stream, messages }),
            }),
            { client, sessions, maxRetries: 0, heartbeatMs: 0 }
          )

        const m1 = [{ role: "user", content: "first question" }]
        const r1 = await send(m1)
        expect(r1.ok).toBe(true)
        await r1.text()

        const m2 = [...m1, { role: "assistant", content: "turn-1" }, { role: "user", content: "second question" }]
        const r2 = await send(m2)
        expect(r2.ok).toBe(true)
        const body2 = await r2.text()
        expect(body2).toContain("recovered-turn-2")
        expect(body2).not.toContain('"error"')
        // Call 1: initial bootstrap; Call 2: delta on old session (failed); Call 3: full bootstrap on fresh session
        expect(calls).toHaveLength(3)
        expect(calls[1].convId).toBe("collections/c/sessions/old")
        expect(calls[2].convId).toBe("")
        expect(calls[2].prompt).toContain("first question")
        expect(calls[2].prompt).toContain("second question")
      }
    }
  })

  // Scenario 2: Mid-stream disconnect / truncated JSON -> clean error framing + session invalidation (no partial replay)
  test("2. mid-stream truncated JSON produces clean SSE error frame, invalidates session, and does not replay partial text", async () => {
    const secret = b64uEncode(new TextEncoder().encode("secret"))
    let streamCalls = 0
    const usedSessions = []
    const fetchImpl = async (url, init) => {
      const u = String(url)
      if (u.includes("/auth/getoxsrf")) return new Response(`)]}'\n${JSON.stringify({ xsrfToken: secret, keyId: "k1" })}`)
      if (u.includes("/widgetCreateSession")) {
        return Response.json({ session: { name: `collections/c/engines/e/sessions/s-${streamCalls + 1}` } })
      }
      if (u.includes("/widgetStreamAssist")) {
        streamCalls++
        usedSessions.push(JSON.parse(init.body).streamAssistRequest.session)
        if (streamCalls === 1) return okStreamResponse("turn-1-ok")
        if (streamCalls === 2) {
          // Emit a valid chunk (long enough to flush gate) then abruptly truncate JSON array
          const firstObj = JSON.stringify({
            streamAssistResponse: { answer: { replies: [{ groundedContent: { content: { text: "Sure, partial output that already streamed to client." } } }] } },
          })
          return new Response(makeStream([`[${firstObj}, {"streamAssistResponse": {"answer":`]), { status: 200 })
        }
        return okStreamResponse("turn-3-fresh")
      }
      return new Response("not found", { status: 404 })
    }
    const client = new DiscoveryEngineClient({
      auth: { cookies: { "__Secure-C_SES": "tok" }, csesidx: "1", tenant_id: "t" },
      fetchImpl,
    })
    const sessions = new SessionStore()
    const post = (messages, stream = true) =>
      handleChatCompletions(
        new Request("http://example.test/v1/chat/completions", {
          method: "POST",
          headers: { "x-session-id": "trunc-sess" },
          body: JSON.stringify({ model: "gemini-3.8-flash", stream, messages }),
        }),
        { client, sessions, maxRetries: 2, retryDelayMs: 1, heartbeatMs: 0 }
      )

    const m1 = [{ role: "user", content: "turn 1" }]
    await (await post(m1, false)).json()

    const m2 = [...m1, { role: "assistant", content: "turn-1-ok" }, { role: "user", content: "turn 2" }]
    const r2 = await post(m2, true)
    const sse = await r2.text()
    expect(sse).toContain('"error"')
    expect(sse).toContain("Truncated JSON stream")
    expect(sse).toContain("data: [DONE]")
    // Must NOT retry after partial content was already emitted (no partial replay)
    expect(streamCalls).toBe(2)

    // Next turn must start a brand-new session because the failed turn invalidated the old one
    const r3 = await post(m2, false)
    expect(r3.ok).toBe(true)
    expect(usedSessions[2]).not.toBe(usedSessions[0])
  })

  // Scenario 3: 429/503 + Retry-After backoff and hard cap (>60s fails fast)
  test("3. 429/503 honors Retry-After backoff and fails fast when Retry-After > 60s", async () => {
    for (const status of [429, 503]) {
      let attempts = 0
      const start = performance.now()
      const client = {
        async *sendStream() {
          attempts++
          if (attempts === 1) throw new ProtocolError(`HTTP ${status}`, { status, retryAfterMs: 30 })
          yield { text: "recovered", sessionName: "collections/c/sessions/1" }
        },
      }
      const res = await handleChatCompletions(
        new Request("http://example.test/v1/chat/completions", {
          method: "POST",
          body: JSON.stringify({ model: "gemini-3.8-flash", messages: [{ role: "user", content: "hi" }] }),
        }),
        { client, sessions: new SessionStore(), retryDelayMs: 5, maxRetries: 2 }
      )
      expect(res.ok).toBe(true)
      expect(attempts).toBe(2)
      expect(performance.now() - start).toBeGreaterThanOrEqual(25)
    }

    // Hard cap: Retry-After > 60_000ms must fail fast with 1 attempt
    let capAttempts = 0
    const capStart = performance.now()
    const capClient = {
      async *sendStream() {
        capAttempts++
        throw new ProtocolError("HTTP 429", { status: 429, retryAfterMs: 65_000 })
      },
    }
    const capRes = await handleChatCompletions(
      new Request("http://example.test/v1/chat/completions", {
        method: "POST",
        body: JSON.stringify({ model: "gemini-3.8-flash", messages: [{ role: "user", content: "hi" }] }),
      }),
      { client: capClient, sessions: new SessionStore(), retryDelayMs: 5, maxRetries: 2 }
    )
    expect(capRes.status).toBe(429)
    expect(capAttempts).toBe(1)
    expect(performance.now() - capStart).toBeLessThan(100)
  })

  // Scenario 4: Concurrent requests on same session serialized via SessionQueue; canceled queued requests exit cleanly
  test("4. concurrent requests serialize on SessionQueue and canceled queued requests exit cleanly", async () => {
    const queue = new SessionQueue()
    const events = []
    let releaseFirst
    const firstGate = new Promise((r) => { releaseFirst = r })

    const p1 = queue.run("sess-1", async () => {
      events.push("p1:start")
      await firstGate
      events.push("p1:end")
      return "one"
    })
    const abort2 = new AbortController()
    const p2 = queue.run(
      "sess-1",
      async () => {
        events.push("p2:start")
        return "two"
      },
      abort2.signal
    )
    const p3 = queue.run("sess-1", async () => {
      events.push("p3:start")
      return "three"
    })

    abort2.abort(new Error("user canceled"))
    await expect(p2).rejects.toThrow("user canceled")
    expect(events).toEqual(["p1:start"])

    releaseFirst()
    expect(await p1).toBe("one")
    expect(await p3).toBe("three")
    expect(events).toEqual(["p1:start", "p1:end", "p3:start"])
  })

  // Scenario 5: Account switch mid-flight -> stale 401/JWT/model response never leaks across accounts
  test("5. account switch mid-flight never sends Account A session with Account B JWT or pollutes Account B caches", async () => {
    let releaseXsrfA
    const xsrfAGate = new Promise((r) => { releaseXsrfA = r })
    const streamAuthLog = []
    const secret = b64uEncode(new TextEncoder().encode("secret"))
    const fetchImpl = async (url, init = {}) => {
      const u = String(url)
      if (u.includes("/auth/getoxsrf")) {
        const cookie = String(init.headers?.Cookie || "")
        if (cookie.includes("SID=acctA")) {
          await xsrfAGate
          return new Response(`)]}'\n${JSON.stringify({ xsrfToken: secret, keyId: "kid-A" })}`)
        }
        return new Response(`)]}'\n${JSON.stringify({ xsrfToken: secret, keyId: "kid-B" })}`)
      }
      if (u.includes("/widgetCreateSession")) {
        const kid = jwtKid(init.headers?.Authorization)
        return Response.json({ session: { name: `collections/c/engines/e/sessions/for-${kid}` } })
      }
      if (u.includes("/widgetStreamAssist")) {
        const kid = jwtKid(init.headers?.Authorization)
        const sess = JSON.parse(init.body).streamAssistRequest.session
        streamAuthLog.push({ kid, sess })
        return okStreamResponse("ok")
      }
      return new Response("not found", { status: 404 })
    }

    const client = new DiscoveryEngineClient({
      auth: { cookies: { SID: "acctA" }, csesidx: "1", tenant_id: "t" },
      fetchImpl,
    })

    const runA = (async () => {
      const out = []
      for await (const c of client.sendStream("", "prompt-from-A")) out.push(c.text)
      return out
    })()

    await Bun.sleep(10)
    // Switch account while runA is mid-flight
    client.updateAuth({ cookies: { SID: "acctB" }, csesidx: "1", tenant_id: "t" })
    releaseXsrfA()

    await expect(runA).rejects.toThrow(/Auth changed/i)
    // Zero cross-account stream calls were made
    expect(streamAuthLog).toHaveLength(0)

    // Account B's own request works cleanly with kid-B and its own session
    const outB = []
    for await (const c of client.sendStream("", "prompt-from-B")) outB.push(c.text)
    expect(outB.join("")).toBe("ok")
    expect(streamAuthLog).toEqual([
      { kid: "kid-B", sess: "collections/c/engines/e/sessions/for-kid-B" },
    ])
  })

  // Scenario 6: Multi-turn (10+ turns) prefix reuse stability and tool-call repair recovery
  test("6. 12-turn conversation reuses session prefix cleanly and recovers via tool-call repair", async () => {
    const prompts = []
    const convIds = []
    let turnCall = 0
    const tools = [
      {
        type: "function",
        function: {
          name: "read_file",
          description: "Read a file.",
          parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
        },
      },
    ]
    const client = {
      async *sendStream(convId, prompt) {
        turnCall++
        convIds.push(convId)
        prompts.push(prompt)
        // On turn 6, emit an invalid tool call first so repair pass triggers
        if (turnCall === 6) {
          yield { text: '<tool_call>{"name":"nonexistent_tool","arguments":{}}</tool_call>', sessionName: "collections/c/sessions/multi" }
          return
        }
        if (turnCall === 7) {
          yield { text: '<tool_call>{"name":"read_file","arguments":{"path":"/tmp/ok.txt"}}</tool_call>', sessionName: "collections/c/sessions/multi" }
          return
        }
        yield { text: `reply-${turnCall}`, sessionName: "collections/c/sessions/multi" }
      },
    }

    const sessions = new SessionStore()
    const history = []
    for (let turn = 1; turn <= 12; turn++) {
      history.push({ role: "user", content: `user-turn-${turn}` })
      const res = await handleChatCompletions(
        new Request("http://example.test/v1/chat/completions", {
          method: "POST",
          headers: { "x-session-id": "long-conv" },
          body: JSON.stringify({ model: "gemini-3.8-flash", messages: [...history], tools }),
        }),
        { client, sessions, maxRetries: 0 }
      )
      expect(res.ok).toBe(true)
      const data = await res.json()
      const msg = data.choices[0].message
      if (turn === 6) {
        expect(data.choices[0].finish_reason).toBe("tool_calls")
        expect(msg.tool_calls).toHaveLength(1)
        expect(msg.tool_calls[0].function.name).toBe("read_file")
        history.push(msg)
        history.push({ role: "tool", tool_call_id: msg.tool_calls[0].id, name: "read_file", content: "file-contents" })
      } else {
        expect(msg.content).toMatch(/^reply-/)
        history.push(msg)
      }
    }

    // Turn 1 bootstraps with empty convId; turns 2..12 (plus repair pass on turn 6) all reuse the same session
    expect(convIds[0]).toBe("")
    for (let i = 1; i < convIds.length; i++) {
      expect(convIds[i]).toBe("collections/c/sessions/multi")
    }
    // Delta prompts stay compact and do not re-send Turn 1 text
    expect(prompts[prompts.length - 1]).not.toContain("user-turn-1\n")
    expect(prompts[prompts.length - 1]).toContain("user-turn-12")
  })
})
```

- [ ] **Step 5.2: Run `tests/stability.test.mjs` to verify RED**

Run:
```bash
cd /Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass/magpie-plugin
bun test tests/stability.test.mjs
```
Expected: FAIL on **1b** (expired stored session returns 404/400 instead of recovering) and **5** (cross-account mid-flight switch does not reject with `Auth changed`).

- [ ] **Step 5.3: Fix cross-account generation guard in `magpie-plugin/src/discovery-engine.mjs` (GREEN part 1)**

1. In `createConversation(signal)` (around line 435):
   Right AFTER `const jwt = await this.getJwt(signal)` add:
   ```js
   if (generation !== this._generation) {
     throw new ProtocolError("Auth changed mid-request", { status: 401 })
   }
   ```
   And right AFTER `const data = await resp.json()` add:
   ```js
   if (generation !== this._generation) {
     throw new ProtocolError("Auth changed mid-request", { status: 401 })
   }
   ```

2. In `sendStream(conversationId, prompt, opts = {})` (around line 528):
   Right AFTER the `if (!sessionName || !sessionName.startsWith("collections/")) { ... }` block AND right AFTER `const jwt = await this.getJwt(opts.signal)`, check:
   ```js
   if (generation !== this._generation) {
     throw new ProtocolError("Auth changed mid-request", { status: 401 })
   }
   ```
   Also right BEFORE `for await (const obj of parseJsonStream(resp.body))`:
   ```js
   if (generation !== this._generation) {
     await resp.body.cancel().catch(() => {})
     throw new ProtocolError("Auth changed mid-request", { status: 401 })
   }
   ```

- [ ] **Step 5.4: Fix expired stored-session fallback in `magpie-plugin/src/openai.mjs` (GREEN part 2)**

1. Add helper near `isRetryableError` in `magpie-plugin/src/openai.mjs`:
   ```js
   function isExpiredSessionError(err) {
     const status = Number(err?.status)
     return status === 400 || status === 404
   }
   ```
2. In `handleChatCompletions()` non-streaming branch (around line 161):
   Pass `isBootstrap: prepared.isBootstrap` into `handleNonStreaming(...)`.
   Inside `handleNonStreaming(...)`, wrap the `generate(...)` call so that if `err` is thrown AND `!isBootstrap && conversationId && isExpiredSessionError(err) && !started()`, we call:
   ```js
   sessions.invalidate(sessionKey)
   const fallbackPrompt = bootstrapPrompt(messages, tools)
   session = await generate({
     client, conversationId: "", prompt: fallbackPrompt, tools, requireTool, allowedTools, signal, retryDelayMs, maxRetries,
     sink,
   })
   ```
   (And use `fallbackPrompt` for `buildUsage(...)` when fallback occurred.)
3. In `handleStreaming(...)` inside `queue.run(sessionKey, async () => { ... })` (around line 415):
   When `generate(...)` throws `err`:
   ```js
   if (!prepared.isBootstrap && prepared.conversationId && isExpiredSessionError(err) && !roleSent) {
     sessions.invalidate(sessionKey)
     prompt = bootstrapPrompt(messages, tools)
     session = await generate({
       client,
       conversationId: "",
       prompt,
       tools,
       requireTool,
       allowedTools,
       signal: workSignal,
       retryDelayMs,
       maxRetries,
       sink,
     })
     workSignal.throwIfAborted()
   } else {
     sessions.invalidate(sessionKey)
     throw err
   }
   ```
   (Change `const prompt = ...` to `let prompt = ...` and extract `const sink = { ... }` so it is not duplicated.)

- [ ] **Step 5.5: Run `tests/stability.test.mjs` and full `bun test` to verify GREEN**

Run:
```bash
cd /Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass/magpie-plugin
bun test tests/stability.test.mjs
bun test
```
Expected: All 6 scenarios in `tests/stability.test.mjs` PASS and the entire `bun test` suite passes with `0 fail`.

- [ ] **Step 5.6: Commit Task 5**

Run:
```bash
cd /Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass
git add magpie-plugin/src/discovery-engine.mjs magpie-plugin/src/openai.mjs magpie-plugin/tests/stability.test.mjs
git commit -m "fix(magpie-plugin): guard cross-account races, fallback expired sessions, add stability suite"
```

---

## Task 6: Universal Cross-Platform Browser Auto-Detection & Fallback (`src/auth-flow.mjs`, `index.mjs`)

**Files:**
- Modify: `magpie-plugin/src/auth-flow.mjs`
- Modify: `magpie-plugin/index.mjs:75-87` (add `{ type: "api", label: "Paste Cookie header, cURL, or JSON credential" }` so fallback paste works in Magpie)
- Modify: `magpie-plugin/tests/auth-flow.test.mjs`

**Interfaces:**
- Produces in `src/auth-flow.mjs`:
  - `detectChromiumBrowser({ platform?, env?, exists?, which? }): { kind: "executable" | "macos-app", path: string, name: string } | null`
  - `buildLaunchCommand(browser, { url, port, profile, platform? }): { command: string, args: string[], mode: "cdp" | "fallback" }`
  - `launchLoginBrowser(opts?): Promise<{ mode: "cdp-existing" | "cdp" | "fallback", browser?: string }>`
  - `createCdpAuthorization(opts?): Promise<...>` (existing signature preserved)

- [ ] **Step 6.1: Add failing cross-platform tests to `magpie-plugin/tests/auth-flow.test.mjs` (RED)**

Import `buildLaunchCommand, detectChromiumBrowser, launchLoginBrowser` from `../src/auth-flow.mjs` and append:

```js
describe("cross-platform browser auto-detection", () => {
  test("respects AIPASS_BROWSER_PATH override on any OS", () => {
    const found = detectChromiumBrowser({
      platform: "linux",
      env: { AIPASS_BROWSER_PATH: "/custom/bin/chromium" },
      exists: () => false,
      which: () => null,
    })
    expect(found).toEqual({ kind: "executable", path: "/custom/bin/chromium", name: "custom" })
  })

  test("respects AIPASS_BROWSER_APP override on macOS and Linux", () => {
    const mac = detectChromiumBrowser({
      platform: "darwin",
      env: { AIPASS_BROWSER_APP: "Arc" },
      exists: () => false,
      which: () => null,
    })
    expect(mac).toEqual({ kind: "macos-app", path: "Arc", name: "Arc" })

    const linux = detectChromiumBrowser({
      platform: "linux",
      env: { AIPASS_BROWSER_APP: "vivaldi" },
      exists: () => false,
      which: (bin) => (bin === "vivaldi" ? "/usr/bin/vivaldi" : null),
    })
    expect(linux).toEqual({ kind: "executable", path: "/usr/bin/vivaldi", name: "vivaldi" })
  })

  test("detects Chromium browsers on macOS, Linux, and Windows", () => {
    const mac = detectChromiumBrowser({
      platform: "darwin",
      env: { HOME: "/Users/test" },
      exists: (p) => p === "/Applications/Google Chrome.app",
      which: () => null,
    })
    expect(mac).toEqual({ kind: "macos-app", path: "/Applications/Google Chrome.app", name: "Google Chrome" })

    const linux = detectChromiumBrowser({
      platform: "linux",
      env: {},
      exists: () => false,
      which: (bin) => (bin === "brave-browser" ? "/usr/bin/brave-browser" : null),
    })
    expect(linux).toEqual({ kind: "executable", path: "/usr/bin/brave-browser", name: "Brave" })

    const win = detectChromiumBrowser({
      platform: "win32",
      env: { LOCALAPPDATA: "C:\\Users\\u\\AppData\\Local", PROGRAMFILES: "C:\\Program Files" },
      exists: (p) => p.endsWith("msedge.exe"),
      which: () => null,
    })
    expect(win?.kind).toBe("executable")
    expect(win?.name).toBe("Microsoft Edge")
    expect(win?.path).toContain("msedge.exe")
  })

  test("returns null when no Chromium browser is installed and builds OS default fallback command", () => {
    for (const [platform, expectedCmd] of [["darwin", "open"], ["linux", "xdg-open"], ["win32", "cmd"]]) {
      const found = detectChromiumBrowser({ platform, env: {}, exists: () => false, which: () => null })
      expect(found).toBeNull()
      const cmd = buildLaunchCommand(null, { url: "https://de.aipass.net/ge/open", port: 9222, profile: "/tmp/p", platform })
      expect(cmd.mode).toBe("fallback")
      expect(cmd.command).toBe(expectedCmd)
      expect(cmd.args).toContain("https://de.aipass.net/ge/open")
    }
  })

  test("builds CDP launch command with --remote-debugging-port and --user-data-dir", () => {
    const macCmd = buildLaunchCommand(
      { kind: "macos-app", path: "/Applications/Brave Browser.app", name: "Brave Browser" },
      { url: "https://de.aipass.net/ge/open", port: 9222, profile: "/tmp/prof", platform: "darwin" }
    )
    expect(macCmd).toEqual({
      mode: "cdp",
      command: "open",
      args: ["-na", "/Applications/Brave Browser.app", "--args", "--remote-debugging-port=9222", "--user-data-dir=/tmp/prof", "https://de.aipass.net/ge/open"],
    })

    const linuxCmd = buildLaunchCommand(
      { kind: "executable", path: "/usr/bin/google-chrome", name: "Google Chrome" },
      { url: "https://de.aipass.net/ge/open", port: 9222, profile: "/tmp/prof", platform: "linux" }
    )
    expect(linuxCmd).toEqual({
      mode: "cdp",
      command: "/usr/bin/google-chrome",
      args: ["--remote-debugging-port=9222", "--user-data-dir=/tmp/prof", "https://de.aipass.net/ge/open"],
    })
  })

  test("createCdpAuthorization surfaces paste instructions when fallback browser mode is used", async () => {
    const auth = await createCdpAuthorization({
      sync: async () => null,
      verify: async () => ({ ok: false }),
      launch: async () => ({ mode: "fallback" }),
      pollMs: 1,
      timeoutMs: 10,
    })
    const out = await auth.callback()
    expect(out.type).toBe("failed")
    expect(out.error).toContain("magpie plugin login gemini-enterprise api")
  })
})
```

- [ ] **Step 6.2: Run test to verify RED**

Run:
```bash
cd /Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass/magpie-plugin
bun test tests/auth-flow.test.mjs
```
Expected: FAIL with `Export named 'detectChromiumBrowser' not found`.

- [ ] **Step 6.3: Implement cross-platform browser detection and fallback in `magpie-plugin/src/auth-flow.mjs` (GREEN part 1)**

Replace `magpie-plugin/src/auth-flow.mjs` with:

```js
/**
 * Magpie OAuth/session-sync login flow for Gemini Enterprise.
 * Cross-platform Chromium auto-detection (Chrome, Brave, Edge, Chromium, Arc, Vivaldi, Opera)
 * with OS default browser fallback + manual paste instructions.
 */

import {
  AIPASS_GE_OPEN_URL,
  serializeAuthState,
  syncFromCDP,
  validateAuthState,
  verifyDiscoveryEngineAuth,
} from "./auth.mjs"
import { spawn } from "node:child_process"
import { existsSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { PROVIDER_ID } from "./models.mjs"

const CDP_PORT = Number(process.env.AIPASS_CDP_PORT || 9222)

const MACOS_APPS = [
  "Google Chrome",
  "Brave Browser",
  "Microsoft Edge",
  "Chromium",
  "Arc",
  "Vivaldi",
  "Opera",
]

const LINUX_BINS = [
  ["google-chrome", "Google Chrome"],
  ["google-chrome-stable", "Google Chrome"],
  ["brave-browser", "Brave"],
  ["brave", "Brave"],
  ["microsoft-edge", "Microsoft Edge"],
  ["microsoft-edge-stable", "Microsoft Edge"],
  ["chromium", "Chromium"],
  ["chromium-browser", "Chromium"],
  ["vivaldi", "Vivaldi"],
  ["vivaldi-stable", "Vivaldi"],
  ["opera", "Opera"],
]

const WINDOWS_REL_PATHS = [
  ["Google\\Chrome\\Application\\chrome.exe", "Google Chrome"],
  ["BraveSoftware\\Brave-Browser\\Application\\brave.exe", "Brave"],
  ["Microsoft\\Edge\\Application\\msedge.exe", "Microsoft Edge"],
  ["Chromium\\Application\\chrome.exe", "Chromium"],
  ["Vivaldi\\Application\\vivaldi.exe", "Vivaldi"],
  ["Programs\\Opera\\opera.exe", "Opera"],
  ["Opera\\opera.exe", "Opera"],
]

function defaultWhich(bin) {
  return typeof Bun !== "undefined" && typeof Bun.which === "function" ? Bun.which(bin) : null
}

/**
 * Auto-detect an installed Chromium-based browser on macOS, Linux, or Windows.
 * Honors `AIPASS_BROWSER_PATH` (executable path) and `AIPASS_BROWSER_APP` (app/binary name).
 */
export function detectChromiumBrowser({
  platform = process.platform,
  env = process.env,
  exists = existsSync,
  which = defaultWhich,
} = {}) {
  const explicitPath = String(env.AIPASS_BROWSER_PATH || "").trim()
  if (explicitPath) {
    return { kind: "executable", path: explicitPath, name: "custom" }
  }

  const explicitApp = String(env.AIPASS_BROWSER_APP || "").trim()
  if (explicitApp) {
    if (platform === "darwin") {
      return { kind: "macos-app", path: explicitApp, name: explicitApp }
    }
    const resolved = which(explicitApp) || explicitApp
    return { kind: "executable", path: resolved, name: explicitApp }
  }

  if (platform === "darwin") {
    const home = env.HOME || homedir()
    for (const app of MACOS_APPS) {
      for (const base of ["/Applications", join(home, "Applications")]) {
        const appPath = join(base, `${app}.app`)
        if (exists(appPath)) return { kind: "macos-app", path: appPath, name: app }
      }
    }
    return null
  }

  if (platform === "win32") {
    const roots = [env.LOCALAPPDATA, env.PROGRAMFILES, env["PROGRAMFILES(X86)"]].filter(Boolean)
    for (const [rel, name] of WINDOWS_REL_PATHS) {
      for (const root of roots) {
        const full = `${root.replace(/[\\/]+$/, "")}\\${rel}`
        if (exists(full)) return { kind: "executable", path: full, name }
      }
    }
    for (const [bin, name] of [
      ["chrome.exe", "Google Chrome"],
      ["brave.exe", "Brave"],
      ["msedge.exe", "Microsoft Edge"],
      ["chromium.exe", "Chromium"],
      ["vivaldi.exe", "Vivaldi"],
      ["opera.exe", "Opera"],
    ]) {
      const resolved = which(bin)
      if (resolved) return { kind: "executable", path: resolved, name }
    }
    return null
  }

  // Linux / BSD
  for (const [bin, name] of LINUX_BINS) {
    const resolved = which(bin)
    if (resolved) return { kind: "executable", path: resolved, name }
  }
  return null
}

/**
 * Build the spawn command/args for either CDP-enabled Chromium or OS default browser fallback.
 */
export function buildLaunchCommand(
  browser,
  { url = AIPASS_GE_OPEN_URL, port = CDP_PORT, profile, platform = process.platform } = {}
) {
  if (browser) {
    const cdpArgs = [`--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, url]
    if (browser.kind === "macos-app") {
      return { mode: "cdp", command: "open", args: ["-na", browser.path, "--args", ...cdpArgs] }
    }
    return { mode: "cdp", command: browser.path, args: cdpArgs }
  }

  if (platform === "darwin") return { mode: "fallback", command: "open", args: [url] }
  if (platform === "win32") return { mode: "fallback", command: "cmd", args: ["/c", "start", "", url] }
  return { mode: "fallback", command: "xdg-open", args: [url] }
}

async function cdpAlive(port = CDP_PORT) {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1500) })
    return r.ok
  } catch {
    return false
  }
}

/**
 * Open a Chromium browser (dedicated profile + CDP) at the sign-in page unless CDP is already up.
 * Falls back to the OS default browser when no Chromium browser is detected.
 */
export async function launchLoginBrowser({
  port = CDP_PORT,
  profile = join(homedir(), ".config", "magpie", "gemini-enterprise-browser"),
  platform = process.platform,
  env = process.env,
  spawnImpl = spawn,
} = {}) {
  if (await cdpAlive(port)) {
    await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(AIPASS_GE_OPEN_URL)}`, {
      method: "PUT",
    }).catch(() => {})
    return { mode: "cdp-existing" }
  }

  const browser = detectChromiumBrowser({ platform, env })
  const { mode, command, args } = buildLaunchCommand(browser, {
    url: AIPASS_GE_OPEN_URL,
    port,
    profile,
    platform,
  })
  const child = spawnImpl(command, args, { detached: true, stdio: "ignore" })
  child?.unref?.()
  return { mode, browser: browser?.name }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const MANUAL_PASTE_HINT =
  "No Chromium browser detected for CDP auto-sync. Opened your default browser instead — " +
  "sign in, open DevTools -> Network -> copy Cookie header or cURL from vertexaisearch.cloud.google, " +
  "then run: magpie plugin login gemini-enterprise api"

/**
 * Build the authorization response for Magpie's `oauth` login method.
 * Reuses a verified live session; otherwise opens a browser and waits for the user to sign in.
 * Stale sessions (e.g. old Keychain cookies) are never accepted.
 */
export async function createCdpAuthorization({
  sync = (opts = {}) => syncFromCDP({ fallbackKeychain: opts.fallbackKeychain ?? true }),
  verify = (state) => verifyDiscoveryEngineAuth(state),
  launch = launchLoginBrowser,
  pollMs = 2000,
  timeoutMs = 300000,
} = {}) {
  const succeed = (state) => ({ type: "success", key: serializeAuthState(state), provider: PROVIDER_ID })

  const attempt = async (opts) => {
    const state = await sync(opts)
    if (!state || !validateAuthState(state).ok) return { error: "No Google Discovery Engine session found." }
    const check = await verify(state)
    return check.ok
      ? { state }
      : { error: check.error || "Synced Google Discovery Engine session has expired (EXPIRED_SIGN_IN)." }
  }

  const first = await attempt({ fallbackKeychain: true })
  if (first.state) {
    return {
      url: "",
      instructions: "Google Discovery Engine session verified and synced.",
      method: "auto",
      callback: async () => succeed(first.state),
    }
  }

  return {
    url: "",
    instructions:
      `${first.error} Opening a browser — sign in to Google there (${AIPASS_GE_OPEN_URL}); ` +
      "it is detected automatically (or run `magpie plugin login gemini-enterprise api` to paste a Cookie/cURL).",
    method: "auto",
    callback: async () => {
      let lastError = first.error
      try {
        const launched = await launch()
        if (launched?.mode === "fallback") {
          lastError = MANUAL_PASTE_HINT
        }
      } catch (err) {
        lastError = `Could not open browser: ${err?.message || err}`
      }
      const deadline = Date.now() + timeoutMs
      do {
        const r = await attempt({ fallbackKeychain: false })
        if (r.state) return succeed(r.state)
        if (r.error !== "No Google Discovery Engine session found.") lastError = r.error
        await sleep(pollMs)
      } while (Date.now() < deadline)
      return { type: "failed", error: `Sign-in not completed in time. Last status: ${lastError}` }
    },
  }
}
```

- [ ] **Step 6.4: Add manual paste `api` auth method to `magpie-plugin/index.mjs` (GREEN part 2)**

In `magpie-plugin/index.mjs`, inside `auth.methods` (around lines 77-84), add the `api` method after the `oauth` method:

```js
      methods: [
        {
          type: "oauth",
          label: "Sign in with browser (auto-detected, no paste)",
          authorize: () => createCdpAuthorization(),
        },
        {
          type: "api",
          label: "Paste Cookie header, cURL, or JSON credential",
        },
      ],
```

- [ ] **Step 6.5: Run tests to verify GREEN**

Run:
```bash
cd /Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass/magpie-plugin
bun test tests/auth-flow.test.mjs
bun test
```
Expected: All tests pass.

- [ ] **Step 6.6: Commit Task 6**

Run:
```bash
cd /Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass
git add magpie-plugin/src/auth-flow.mjs magpie-plugin/index.mjs magpie-plugin/tests/auth-flow.test.mjs
git commit -m "feat(magpie-plugin): cross-platform Chromium auto-detection and default browser fallback"
```

---

## Task 7: Zero-Dependency 1-Command Installer (`bin/install.mjs` + `package.json`)

**Files:**
- Create: `magpie-plugin/bin/install.mjs`
- Modify: `magpie-plugin/package.json`
- Create: `magpie-plugin/tests/installer.test.mjs`

**Interfaces:**
- Produces in `magpie-plugin/bin/install.mjs`:
  - `installPlugin({ configPath?, pluginDir?, now? }): { configPath: string, backupPath: string | null, pluginDir: string, action: "added" | "updated" | "unchanged" }`
  - Executable CLI (`bun ./magpie-plugin/bin/install.mjs`)

- [ ] **Step 7.1: Write failing tests in `magpie-plugin/tests/installer.test.mjs` (RED)**

Create `magpie-plugin/tests/installer.test.mjs`:

```js
import { afterEach, describe, expect, test } from "bun:test"
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { installPlugin } from "../bin/install.mjs"

const dirs = []
function makeTempDir() {
  const d = mkdtempSync(join(tmpdir(), "magpie-installer-test-"))
  dirs.push(d)
  return d
}

afterEach(() => {
  while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true })
})

describe("bin/install.mjs", () => {
  test("creates plugins.json on fresh machine", () => {
    const dir = makeTempDir()
    const configPath = join(dir, ".config", "magpie", "plugins.json")
    const pluginDir = join(dir, "repo", "magpie-plugin")
    const res = installPlugin({ configPath, pluginDir, now: "2026-12-23T00:00:00.000Z" })
    expect(res.action).toBe("added")
    expect(res.backupPath).toBeNull()
    const parsed = JSON.parse(readFileSync(configPath, "utf8"))
    expect(parsed.plugins).toEqual([{ spec: pluginDir, addedAt: "2026-12-23T00:00:00.000Z" }])
  })

  test("preserves other plugins and top-level keys, backs up file, replaces stale copy, and is idempotent", () => {
    const dir = makeTempDir()
    const configPath = join(dir, "plugins.json")
    const initial = {
      plugins: [
        { spec: "@magpie-community/opencode-agy-tui-auth@latest", addedAt: "2026-12-22T11:38:28Z" },
        { spec: "/old/stale/magpie-plugin", addedAt: "2026-12-22T14:01:57Z" },
      ],
      left: [{ package: "@magpie-community/agent-agy", at: 1 }],
    }
    writeFileSync(configPath, JSON.stringify(initial, null, 2) + "\n")

    const canonical = join(dir, "hermes-aipass", "magpie-plugin")
    const r1 = installPlugin({ configPath, pluginDir: canonical, now: "2026-12-23T12:00:00Z" })
    expect(r1.action).toBe("updated")
    expect(r1.backupPath).toBe(`${configPath}.bak`)
    expect(existsSync(r1.backupPath)).toBe(true)
    expect(JSON.parse(readFileSync(r1.backupPath, "utf8"))).toEqual(initial)

    const after1 = JSON.parse(readFileSync(configPath, "utf8"))
    expect(after1.left).toEqual(initial.left)
    expect(after1.plugins).toEqual([
      { spec: "@magpie-community/opencode-agy-tui-auth@latest", addedAt: "2026-12-22T11:38:28Z" },
      { spec: canonical, addedAt: "2026-12-23T12:00:00Z" },
    ])

    // Second run is idempotent
    const r2 = installPlugin({ configPath, pluginDir: canonical, now: "2026-12-24T00:00:00Z" })
    expect(r2.action).toBe("unchanged")
    const after2 = JSON.parse(readFileSync(configPath, "utf8"))
    expect(after2).toEqual(after1)
  })
})
```

- [ ] **Step 7.2: Run test to verify RED**

Run:
```bash
cd /Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass/magpie-plugin
bun test tests/installer.test.mjs
```
Expected: FAIL because `../bin/install.mjs` does not exist.

- [ ] **Step 7.3: Create `magpie-plugin/bin/install.mjs` (GREEN part 1)**

Create `magpie-plugin/bin/install.mjs`:

```js
#!/usr/bin/env bun
/**
 * Zero-dependency 1-command installer for `opencode-gemini-enterprise-auth`.
 * Registers the canonical plugin directory in `~/.config/magpie/plugins.json`
 * (idempotent, backs up existing file, preserves unrelated plugins and keys).
 */

import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const SELF_FILE = fileURLToPath(import.meta.url)
const DEFAULT_PLUGIN_DIR = resolve(dirname(SELF_FILE), "..")
const DEFAULT_CONFIG_PATH = join(homedir(), ".config", "magpie", "plugins.json")

function isSamePluginSpec(spec, canonicalDir) {
  const s = String(spec || "").trim()
  if (!s) return false
  if (s === canonicalDir) return true
  const normalized = s.replace(/\\/g, "/").replace(/\/+$/, "")
  return (
    normalized.endsWith("/magpie-plugin") ||
    normalized === "opencode-gemini-enterprise-auth" ||
    normalized.startsWith("opencode-gemini-enterprise-auth@")
  )
}

/**
 * Register `pluginDir` inside Magpie's `plugins.json`.
 * @param {{ configPath?: string, pluginDir?: string, now?: string }} [opts]
 */
export function installPlugin({
  configPath = process.env.MAGPIE_PLUGINS_JSON || DEFAULT_CONFIG_PATH,
  pluginDir = DEFAULT_PLUGIN_DIR,
  now = new Date().toISOString(),
} = {}) {
  const canonicalDir = existsSync(pluginDir) ? realpathSync(pluginDir) : resolve(pluginDir)
  const resolvedConfig = resolve(configPath)
  mkdirSync(dirname(resolvedConfig), { recursive: true })

  let data = { plugins: [] }
  let backupPath = null
  if (existsSync(resolvedConfig)) {
    const raw = readFileSync(resolvedConfig, "utf8")
    try {
      const parsed = JSON.parse(raw)
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("Expected a JSON object")
      }
      data = parsed
    } catch (err) {
      throw new Error(`Invalid JSON in ${resolvedConfig}: ${err?.message || err}`)
    }
    backupPath = `${resolvedConfig}.bak`
    copyFileSync(resolvedConfig, backupPath)
  }

  const existingPlugins = Array.isArray(data.plugins) ? data.plugins : []
  const matching = existingPlugins.filter((p) => isSamePluginSpec(p?.spec, canonicalDir))
  const alreadyExact = matching.length === 1 && matching[0].spec === canonicalDir

  if (alreadyExact) {
    return { configPath: resolvedConfig, backupPath, pluginDir: canonicalDir, action: "unchanged" }
  }

  const nextPlugins = []
  let inserted = false
  for (const entry of existingPlugins) {
    if (isSamePluginSpec(entry?.spec, canonicalDir)) {
      if (!inserted) {
        nextPlugins.push({ spec: canonicalDir, addedAt: now })
        inserted = true
      }
      continue
    }
    nextPlugins.push(entry)
  }
  if (!inserted) {
    nextPlugins.push({ spec: canonicalDir, addedAt: now })
  }

  const nextData = { ...data, plugins: nextPlugins }
  const tmpPath = `${resolvedConfig}.tmp-${process.pid}`
  writeFileSync(tmpPath, JSON.stringify(nextData, null, 2) + "\n", "utf8")
  renameSync(tmpPath, resolvedConfig)

  return {
    configPath: resolvedConfig,
    backupPath,
    pluginDir: canonicalDir,
    action: matching.length > 0 ? "updated" : "added",
  }
}

function isDirectCli() {
  const entry = process.argv[1]
  if (!entry) return false
  try {
    return realpathSync(entry) === realpathSync(SELF_FILE)
  } catch {
    return resolve(entry) === resolve(SELF_FILE)
  }
}

if (isDirectCli()) {
  const args = process.argv.slice(2)
  const cfgIdx = args.indexOf("--config")
  const configPath = cfgIdx >= 0 && args[cfgIdx + 1] ? args[cfgIdx + 1] : undefined
  const res = installPlugin({ configPath })
  console.log(`[opencode-gemini-enterprise-auth] ${res.action}: ${res.pluginDir}`)
  console.log(`Config: ${res.configPath}${res.backupPath ? ` (backup: ${res.backupPath})` : ""}`)
  console.log("Next step: magpie plugin login gemini-enterprise")
}
```

- [ ] **Step 7.4: Make `bin/install.mjs` executable and update `magpie-plugin/package.json` (GREEN part 2)**

Run:
```bash
chmod +x /Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass/magpie-plugin/bin/install.mjs
```

Update `magpie-plugin/package.json` to add `"bin"` and include `"bin/**/*.mjs"` in `"files"`:
```json
  "bin": {
    "opencode-gemini-enterprise-install": "./bin/install.mjs"
  },
  "files": [
    "index.mjs",
    "bin/**/*.mjs",
    "src/**/*.mjs",
    "README.md"
  ],
```

- [ ] **Step 7.5: Run tests to verify GREEN**

Run:
```bash
cd /Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass/magpie-plugin
bun test tests/installer.test.mjs
bun test
```
Expected: All tests pass.

- [ ] **Step 7.6: Commit Task 7**

Run:
```bash
cd /Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass
git add magpie-plugin/bin/install.mjs magpie-plugin/package.json magpie-plugin/tests/installer.test.mjs
git commit -m "feat(magpie-plugin): add zero-dependency 1-command installer (bin/install.mjs)"
```

---

## Task 8: Install Locally, Verify Magpie Loads Canonical Plugin, Then Remove Stale Duplicate

**CRITICAL ORDER:** Never delete `../magpie-plugin` before Step 8.2 succeeds!

- [ ] **Step 8.1: Run the installer on this machine**

Run:
```bash
cd /Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass
bun ./magpie-plugin/bin/install.mjs
```
Expected output contains:
- `updated: /Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass/magpie-plugin`
- `Config: /Users/timem/.config/magpie/plugins.json (backup: /Users/timem/.config/magpie/plugins.json.bak)`

- [ ] **Step 8.2: Verify `~/.config/magpie/plugins.json` and `magpie plugin list --json`**

Run:
```bash
cat ~/.config/magpie/plugins.json
magpie plugin list --json
```
Expected:
- `~/.config/magpie/plugins.json` contains `@magpie-community/opencode-agy-tui-auth@latest` AND `/Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass/magpie-plugin` (and preserves `"left"`).
- `~/.config/magpie/plugins.json` does **NOT** contain the old `/Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/magpie-plugin`.
- `magpie plugin list --json` shows `"provides": ["gemini-enterprise"]` loaded from `/Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass/magpie-plugin`.

- [ ] **Step 8.3: Remove the stale duplicate directory outside the repo (ONLY after Step 8.2 passed)**

Run:
```bash
rm -rf /Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/magpie-plugin
ls -la /Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/
magpie plugin list --json
```
Expected:
- Stale `/Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/magpie-plugin` is gone.
- `magpie plugin list --json` STILL loads `gemini-enterprise` cleanly from `hermes-aipass/magpie-plugin`.

---

## Task 9: Repository Cleanup (Remove Legacy Python Bridge + Update CI & Docs)

**Files:**
- Delete via `git rm`: `hermes_aipass/`, `tests/`, `bin/`, `__init__.py`, `plugin.yaml`, `pyproject.toml`, `pyrightconfig.json`, `uv.lock`, `PLAN-gemini-enterprise.md`, `.vscode/settings.json`
- Clean untracked Python build artifacts: `.venv/`, `__pycache__/`, `freeapi_th_ai_gemini_enterprise.egg-info/`
- Keep: `LICENSE`, `CHANGELOG.md`, `.gitignore`, `README.md`, `README.en.md`, `docs/`, `magpie-plugin/`, `.github/workflows/test.yml`
- Modify: `.github/workflows/test.yml`, `README.md`, `README.en.md`, `magpie-plugin/README.md`

- [ ] **Step 9.1: Remove legacy Python bridge files from git**

Run:
```bash
cd /Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass
git rm -r hermes_aipass tests bin __init__.py plugin.yaml pyproject.toml pyrightconfig.json uv.lock PLAN-gemini-enterprise.md .vscode/settings.json
rm -rf .venv __pycache__ freeapi_th_ai_gemini_enterprise.egg-info
ls -la
```
Verify `LICENSE`, `CHANGELOG.md`, `README.md`, `README.en.md`, `magpie-plugin/`, `.github/` are all still present.

- [ ] **Step 9.2: Update `.github/workflows/test.yml` to run Bun tests for `magpie-plugin`**

Replace `.github/workflows/test.yml` with:

```yaml
name: test

on:
  push:
  pull_request:

jobs:
  unit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: oven-sh/setup-bun@v2
      - run: bun test
        working-directory: magpie-plugin
      - run: git diff --check
```

- [ ] **Step 9.3: Run final AFTER benchmark and full test suite to get exact verified numbers for READMEs and final report**

Run:
```bash
cd /Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass/magpie-plugin
bun test
bun scripts/benchmark.mjs . 50 > /tmp/magpie-bench-after.json
```
Compare before vs after:
```bash
python3 - <<'EOF'
import json
b = json.load(open('/tmp/magpie-bench-before.json'))['results']
a = json.load(open('/tmp/magpie-bench-after.json'))['results']
keys = [
  'first_turn_20ms_upstream',
  'fingerprint_warm_turn_60msgs',
  'catalog_80tools',
  'gate_first_output',
  'jwt_sign',
  'chat_stream_mock_catalog_20ms',
  'concurrent_chat_10ms_upstream',
  'concurrent_catalog',
]
for k in keys:
    print(f"=== {k}")
    print("  BEFORE:", json.dumps(b.get(k)))
    print("  AFTER :", json.dumps(a.get(k)))
EOF
```
Confirm every optimization shows a measured gain (or parity) and zero regressions!

- [ ] **Step 9.4: Update `README.md`, `README.en.md`, and `magpie-plugin/README.md`**

In all three files:
1. Update the Quick Start install step to show ONE clear path:
   ```bash
   git clone https://github.com/newbiexM/FreeAPI-TH-AI-Gemini-Enterprise.git
   cd FreeAPI-TH-AI-Gemini-Enterprise
   bun ./magpie-plugin/bin/install.mjs
   ```
   (And mention `magpie plugin add ./magpie-plugin` as equivalent alternative.)
2. Document universal cross-platform browser login (Chrome, Brave, Edge, Chromium, Arc, Vivaldi, Opera on macOS / Linux / Windows + `AIPASS_BROWSER_APP` / `AIPASS_BROWSER_PATH` + default browser fallback + `magpie plugin login gemini-enterprise api`).
3. Remove the `Legacy / Archive: Python Bridge (hermes_aipass/)` section from `README.md` and `README.en.md`.
4. Update test count badge and benchmark table with the **exact** numbers observed in Step 9.3.

- [ ] **Step 9.5: Commit Task 9**

Run:
```bash
cd /Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass
git add -A
git status
git commit -m "chore: remove legacy Python bridge, update CI to Bun, refresh README setup"
```

---

## Task 10: Final Verification, Push to `origin/main`, and Report

- [ ] **Step 10.1: Run full verification suite**

Run:
```bash
cd /Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass/magpie-plugin
bun test
cd ..
git diff --check
git status
```
Expected: `0 fail`, clean `git status`, no whitespace errors.

- [ ] **Step 10.2: Push to `origin/main` (NO force-push) and verify remote matches HEAD**

Run:
```bash
cd /Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass
git push origin main
git log -n 2 --oneline --decorate
git rev-parse HEAD origin/main
cat ~/.config/magpie/plugins.json
```
Expected:
- `HEAD` and `origin/main` print the exact same commit hash.
- `git status` is clean (`nothing to commit, working tree clean`).
- `~/.config/magpie/plugins.json` points to `/Users/timem/Desktop/DevEm/hermes-TH-Ai-Pass_gemini-enterprise/hermes-aipass/magpie-plugin`.

- [ ] **Step 10.3: Deliver final report**

Include ONLY verified data from this session:
1. **Before/After Benchmark Table** (`p50` / `p95` / `max` + concurrent callers) from `/tmp/magpie-bench-before.json` vs `/tmp/magpie-bench-after.json`.
2. **Full `bun test` Summary** (exact pass/fail/files/expect counts).
3. **Exact Git Commit Hash** pushed to `origin/main` and **confirmed local install path** in `~/.config/magpie/plugins.json`.
