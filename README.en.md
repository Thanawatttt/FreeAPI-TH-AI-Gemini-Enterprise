# FreeAPI-TH-AI-Gemini-Enterprise

<p align="center">
  <a href="https://github.com/newbiexM/FreeAPI-TH-AI-Gemini-Enterprise/actions/workflows/test.yml">
    <img src="https://github.com/newbiexM/FreeAPI-TH-AI-Gemini-Enterprise/actions/workflows/test.yml/badge.svg" alt="CI Status" />
  </a>
  <img src="https://img.shields.io/badge/Runtime-Bun%201.3%2B%20(Native%20ESM)-f9f1e1?style=for-the-badge&logo=bun&logoColor=black" alt="Bun Runtime" />
  <img src="https://img.shields.io/badge/Magpie%20Tests-133%20Passed-success?style=for-the-badge" alt="Magpie Tests" />
  <img src="https://img.shields.io/badge/Protocol-OpenAI%20SSE-orange?style=for-the-badge" alt="Protocol" />
  <img src="https://img.shields.io/badge/Auth-Browser%20%2F%20Keychain%20%2F%20Paste-blue?style=for-the-badge" alt="Auth" />
  <img src="https://img.shields.io/badge/License-MIT-green?style=for-the-badge" alt="License" />
</p>

<p align="center">
  <a href="README.md">ภาษาไทย</a> | <strong>English</strong>
</p>

<p align="center">
  Native <b>Magpie / OpenCode</b> provider plugin for <b>Google Gemini Enterprise (TH-AI Passport)</b>.<br>
  Connects directly to Google Discovery Engine using Web Standard APIs — <b>no local Python daemon required</b>.
</p>

<p align="center">
  <a href="#-quick-start-magpie-plugin">Quick Start</a> •
  <a href="#-model-matrix">Model Matrix</a> •
  <a href="#%EF%B8%8F-configuration--environment-variables">Configuration</a> •
  <a href="#%EF%B8%8F-current-architecture-magpie-plugin">Architecture</a> •
  <a href="#-troubleshooting">Troubleshooting</a> •
  <a href="#-testing--verification">Testing</a>
</p>

> The Magpie plugin in [`magpie-plugin/`](magpie-plugin/) is the primary project. It runs on Bun and needs no Python dependencies.

---

## 🚀 Quick Start (Magpie Plugin)

This project runs as a **Magpie Provider Plugin** (a unified model router for AI coding agents such as Antigravity, Claude Code, Codex, OpenCode, etc.). Follow these 4 steps to get started:

### 1. Install Magpie (if not installed)
- Install **Magpie** (Desktop App / CLI) and verify the `magpie` command in your terminal:
  ```bash
  magpie --version
  ```

### 2. Clone the Repo and Install the Plugin in One Command
```bash
git clone https://github.com/newbiexM/FreeAPI-TH-AI-Gemini-Enterprise.git
cd FreeAPI-TH-AI-Gemini-Enterprise
bun ./magpie-plugin/bin/install.mjs
magpie plugin list --json
```

### 3. Sign In to TH-AI Passport
Choose one of the following methods:
```bash
# Option 1 (Recommended): Open a detected browser and sign in to TH-AI Passport
magpie plugin login gemini-enterprise

# Option 2: Paste Cookie header, cURL command, or JSON credential manually
magpie plugin login gemini-enterprise api
```

### 4. Select a Model in Magpie
- Open **Magpie** (or restart the app after your first plugin install).
- Choose a model under **Google Gemini Enterprise (TH-AI)** such as `Gemini 4 Carbon`, `Gemini 4 Neon`, `Gemini 4 Hydrogen`, `Gemini 4 Argon`, or `Gemini 3.8 Flash`.
- Or assign it to an agent via CLI:
  ```bash
  magpie ls                                        # List detected agents
  magpie <agent> gemini-enterprise/gemini-4-argon  # e.g. magpie claude gemini-enterprise/gemini-4-argon
  ```

Chrome, Brave, Edge, Chromium, Arc, Vivaldi, and Opera are detected on macOS, Linux, and Windows. If no Chromium browser is found, the installer opens the system default browser and shows how to paste Cookie/cURL credentials with `magpie plugin login gemini-enterprise api`. See [`magpie-plugin/README.md`](magpie-plugin/README.md) for details.

---

## 🎯 Model Matrix

Supported prefixes stripped by `normalizeModelId()`: `freeapi-th-ai-gemini-enterprise/`, `freeapi/`, `th-ai/`, `gemini-enterprise/`, `aipass-gemini-enterprise/`, `gemini/`, `aipass/`.

| Model ID | Display Name | Thinking Levels | Context Window |
| :--- | :--- | :--- | :---: |
| `gemini-4-carbon` | **Gemini 4 Carbon** | `low`, `medium`, `high` | 1,048,576 |
| `gemini-4-neon` | **Gemini 4 Neon** | `low`, `medium`, `high`, `max` | 1,048,576 |
| `gemini-4-hydrogen` | **Gemini 4 Hydrogen** | `low`, `medium`, `high`, `max` | 1,048,576 |
| `gemini-4-argon` | **Gemini 4 Argon** | `low`, `medium`, `high` | 1,048,576 |
| `gemini-3.8-flash` | **Gemini 3.8 Flash** *(Default)* | `low`, `medium`, `high` | 1,048,576 |
| `gemini-3.5-flash` | **Gemini 3.5 Flash** | `low`, `medium`, `high` | 1,048,576 |
| `gemini-3.5-flash-lite` | **Gemini 3.5 Flash Lite** | `low`, `medium`, `high` | 1,048,576 |
| `gemini-3.1-pro-preview` | **Gemini 3.1 Pro Preview** | `low`, `medium`, `high`, `max` | 1,048,576 |

Dynamic models enabled on the authenticated TH-AI Passport portal are discovered via `fetchAvailableModels()` and merged with the built-in catalog.

---

## ⚙️ Configuration & Environment Variables

| Env Var | Default | Description |
| :--- | :---: | :--- |
| `AIPASS_BROWSER_PATH` | *(Auto-detected)* | Override the Chromium executable path (e.g., `/usr/bin/google-chrome` or `C:\...\chrome.exe`) |
| `AIPASS_BROWSER_APP` | *(Auto-detected)* | Override the browser application/binary name (e.g., `Arc`, `Brave Browser`, `chrome.exe`) |
| `GE_DEBUG` | Unset | Set to `1` to write privacy-safe debug metadata (counts only, no raw response text) under `~/.config/magpie/` |

---

## 🏗️ Current Architecture (`magpie-plugin`)

```mermaid
flowchart TD
    subgraph Clients["Clients"]
        MAGPIE["Magpie / OpenCode Host"]
        OAI["OpenAI-compatible Requests"]
    end

    subgraph Plugin["magpie-plugin (Native Bun ESM)"]
        ENTRY["index.mjs<br/>GeminiEnterprisePlugin<br/>(client &amp; generation-scoped SessionStore)"]
        ADAPTER["src/openai.mjs<br/>handleChatCompletions<br/>(SSE &amp; JSON adapter, retry/backoff)"]
        MODELS["src/models.mjs<br/>normalizeModelId &amp; resolveModel<br/>(fast static path + background refresh)"]
        QUEUE["src/sessions.mjs + src/queue.mjs<br/>LRU Prefix SessionStore &amp;<br/>per-session FIFO Queue (abort-safe)"]
        STREAM["src/streaming.mjs<br/>StreamInterceptor (gateChars: 120)<br/>Incremental code masking, thought split,<br/>strict declared-tool validation"]
        TOOLS["src/tool-catalog.mjs<br/>compactCatalog &amp; validateCall"]
        CLIENT["src/discovery-engine.mjs<br/>DiscoveryEngineClient<br/>(single-flight JWT &amp; catalog,<br/>generation-guarded 401 refresh,<br/>header-only timeout, parseJsonStream)"]
    end

    subgraph Upstream["Google Discovery Engine (TH-AI Passport)"]
        XSRF["/auth/getoxsrf<br/>→ Web Crypto HS256 JWT"]
        CREATE["widgetCreateSession"]
        ASSIST["widgetStreamAssist<br/>(toolsSpec enabled by default)"]
        PORTAL["Portal HTML<br/>(Dynamic enabled model discovery)"]
    end

    MAGPIE --> ENTRY
    OAI --> ADAPTER
    ENTRY --> ADAPTER
    ADAPTER --> MODELS
    ADAPTER --> QUEUE
    QUEUE --> CLIENT
    CLIENT --> STREAM
    STREAM --> TOOLS

    MODELS -.->|background single-flight| PORTAL
    CLIENT --> XSRF
    CLIENT --> CREATE
    CLIENT --> ASSIST
```

### 🛠️ Project Structure

```text
magpie-plugin/
├── index.mjs                 # Magpie plugin entry point & generation-scoped SessionStore manager
├── bin/install.mjs           # Idempotent installer updating ~/.config/magpie/plugins.json
├── src/
│   ├── auth.mjs              # Cookie / cURL / JSON credential parser & macOS Keychain reader
│   ├── auth-flow.mjs         # Cross-platform Chromium detection & CDP/session verification flow
│   ├── discovery-engine.mjs  # Direct Google Discovery Engine client (JWT, Session, Stream)
│   ├── openai.mjs            # OpenAI Chat Completions adapter (SSE / JSON, retry & abort handling)
│   ├── models.mjs            # Model catalog, prefix normalization & background discovery
│   ├── prompting.mjs         # Prompt framing, tool-output pruning & policy sanitization
│   ├── sessions.mjs          # LRU prefix-fingerprint cache for conversation reuse
│   ├── queue.mjs             # Per-session FIFO queue with AbortSignal support
│   ├── streaming.mjs         # StreamInterceptor splitting thought, content & tool_calls
│   ├── tool-catalog.mjs      # Compact tool schema rendering & call validation
│   └── debug.mjs             # Privacy-safe debug logger (active when GE_DEBUG=1)
└── tests/                    # Automated test suite (28 files, 133 tests)
```

---

## ✨ Key Capabilities & Reliability Hardening

- **Direct Discovery Engine Streaming**: Exchanges session cookies for an HS256 JWT via Web Crypto, creates/reuses conversations, and streams responses through an incremental UTF-8 JSON parser (`parseJsonStream`).
- **Generation-Scoped Auth & Cache Isolation**:
  - `updateAuth()` preserves JWT and model caches when equivalent credentials are supplied (including reordered cookie keys).
  - Real credential changes increment `_generation`, drop old caches/in-flight requests, and isolate `SessionStore` per `(client, generation)` via `WeakMap`.
  - 401 refresh/retry paths in `_loadModels`, `_loadJwt`, `createConversation`, and `sendStream` verify and sync `generation` so stale 401s cannot cross accounts while valid retries succeed cleanly.
- **Single-Flight Concurrency & Non-Blocking Catalog**:
  - Concurrent JWT and catalog requests share one upstream call; aborting one waiter does not cancel other waiters.
  - Known models (via shared `normalizeModelId()` / `MODEL_PREFIXES`) serve immediately without blocking response headers on catalog discovery, triggering background refresh when stale.
- **Safe Streaming & Tool Parsing (`gateChars: 120`)**:
  - `no tools` or `tool_choice: "none"` disables tool parsing completely (`parseTools: false`).
  - Incremental line-anchored code masking keeps fenced (` ``` ` / `~~~`, including nested fences) and matched inline code examples literal without leaking thought-block backticks or stripping opening fences emitted after `<tool_call>`.
  - `StreamInterceptor` separates explicit `<thought>`/`<think>`/`<reasoning>` blocks from ordinary Markdown headings without duplicating content into `reasoning_content`.
  - `sendStream()` clears its header timeout once response headers arrive, and canceling a stream preserves existing session context.
- **Enterprise Tools Preserved**: `toolsSpec` (`serverTools`) remains enabled by default for Discovery Engine data stores and tool registry access.
- **Privacy-Safe Debugging**: `debugDump` logs counts only (no raw assistant response text), and `RefusalDetected` scrubs raw text from error messages.

---

## 🩺 Troubleshooting

| Symptom | Likely Cause | Fix |
| :--- | :--- | :--- |
| **`magpie plugin login` does not launch browser** | Chromium browser not found in default paths | Set `AIPASS_BROWSER_PATH` or `AIPASS_BROWSER_APP` and retry, or use `magpie plugin login gemini-enterprise api` to paste Cookie/cURL |
| **`401` / expired session error** | TH-AI Passport cookie expired and auto-refresh failed | Re-run `magpie plugin login gemini-enterprise` to sync a fresh session |
| **Plugin not visible after running `install.mjs`** | Magpie host needs a reload | Restart Magpie and verify with `magpie plugin list --json` |
| **Need detailed request diagnostics** | Inspecting payload sizes or tool counts | Run Magpie with `GE_DEBUG=1` for privacy-safe debug logs |

---

## 📊 Synthetic Benchmarks (Bun 1.3.13)

Measured with 50 samples (20 samples for prewarm/first-turn), after 20 warmup rounds, using a local mock transport. These numbers do not measure Google upstream latency.

| Scenario | Before p50 / p95 / max | After p50 / p95 / max | Result |
|---|---:|---:|---|
| Fingerprint 60 messages (ms) | 0.134 / 0.159 / 0.175 | 0.077 / 0.127 / 0.164 | p50 down 43% |
| Catalog 80 tools (ms) | 0.317 / 0.439 / 1.499 | 0.083 / 0.094 / 0.095 | p50 down 74% |
| Refusal gate before first output (4-char chunks) | 120 / 120 / 120 chars | 36 / 36 / 36 chars | 70% fewer chars buffered |
| First turn after prewarm (ms) | 21.102 / 24.816 / 25.301 | 7.233 / 9.484 / 10.069 | upstream calls 3 → 1 |
| Cold first turn (ms) | 19.850 / 24.545 / 25.661 | 19.739 / 22.653 / 26.739 | no clear regression |

Concurrent catalog: 4 callers shared one upstream request before and after, preserving single-flight behavior.

---

## 🧪 Testing & Verification

```bash
cd magpie-plugin
bun test
```

Latest verified suite: **133 pass, 0 fail** across 28 test files.

To reproduce the synthetic benchmarks from the Git root:

```bash
mkdir -p /tmp/magpie-baseline
git archive f851547 magpie-plugin | tar -x -C /tmp/magpie-baseline
(cd magpie-plugin && bun scripts/benchmark.mjs /tmp/magpie-baseline/magpie-plugin 50)
(cd magpie-plugin && bun scripts/benchmark.mjs . 50)
```

---

## 🙏 Acknowledgements & Attribution

Special thanks to [Chayawat Chommatchaya (Yeet2042)](https://github.com/Yeet2042) for creating the foundational project [hermes-aipass](https://github.com/Yeet2042/hermes-aipass) — the original inspiration and ancestor codebase that made this Gemini Enterprise integration possible.

---

## 📄 License

Distributed under the [MIT License](LICENSE).
