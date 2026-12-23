# opencode-gemini-enterprise-auth

> [Quick Start (ภาษาไทย)](../README.md) | [Quick Start (English)](../README.en.md)

Native **Magpie / OpenCode** provider plugin for **Google Gemini Enterprise (TH-AI Passport)** powered directly by Google Discovery Engine (`widgetCreateSession` + `widgetStreamAssist`).

Runs 100% inside Magpie's Bun runtime — **no Python bridge daemon required**.

## Features

- **Direct Discovery Engine Streaming**: XSRF → HS256 JWT (Web Crypto) → incremental UTF-8 `parseJsonStream` over `widgetStreamAssist` (`toolsSpec` enabled by default)
- **Generation-Scoped Auth & Caching**: Preserves caches on equivalent credential updates, drops stale caches/in-flight work on real auth changes, isolates `SessionStore` per `(client, generation)`, and guards 401 refresh/retry paths against cross-account races
- **Single-Flight Concurrency & Fast Catalog**: Deduplicates concurrent JWT and portal catalog requests with abort isolation; known models stream without blocking on catalog discovery
- **Safe Real-Time SSE (`gateChars: 120`)**: Streams `delta.content`, `delta.reasoning_content`, and declared `delta.tool_calls` with incremental line-anchored Markdown code masking, strict `no tools` / `tool_choice: "none"` handling, and header-only fetch timeouts
- **Session Reuse**: In-memory LRU prefix-fingerprint cache with per-session FIFO queue and abort cleanup
- **Cross-platform Authentication**: Detects Chrome, Brave, Edge, Chromium, Arc, Vivaldi, and Opera on macOS, Linux, and Windows; supports `AIPASS_BROWSER_PATH` / `AIPASS_BROWSER_APP` overrides and system-browser fallback with manual Cookie/cURL/JSON paste instructions

## Install in Magpie

From the repository root, run:

```bash
bun ./magpie-plugin/bin/install.mjs
magpie plugin list --json
```

If you are already in `magpie-plugin/`, run `bun ./bin/install.mjs`.

## Sign In

```bash
# Option 1: Auto-sync from browser CDP (:9222) or existing macOS Keychain
magpie plugin login gemini-enterprise

# Option 2: Paste Cookie header, cURL command, or JSON credential
magpie plugin login gemini-enterprise api
```

## Supported Models

- `gemini-4-carbon` (default thinking: `high`)
- `gemini-4-neon` (default thinking: `medium`)
- `gemini-4-hydrogen` (default thinking: `medium`)
- `gemini-4-argon` (default thinking: `high`)
- `gemini-3.8-flash` (default thinking: `low`)
- `gemini-3.5-flash` (default thinking: `low`)
- `gemini-3.5-flash-lite` (default thinking: `low`)
- `gemini-3.1-pro-preview` (default thinking: `medium`)

Provider prefixes handled by `normalizeModelId()`: `freeapi-th-ai-gemini-enterprise/`, `freeapi/`, `th-ai/`, `gemini-enterprise/`, `aipass-gemini-enterprise/`, `gemini/`, `aipass/`.

## Environment Variables

- `AIPASS_BROWSER_PATH` — Override the Chromium executable path used by `magpie plugin login gemini-enterprise`
- `AIPASS_BROWSER_APP` — Override the browser application/binary name (e.g., `Arc`, `Brave Browser`, `chrome.exe`)
- `GE_DEBUG=1` — Enable privacy-safe debug logs (counts only, no raw response text) under `~/.config/magpie/`

## Development & Tests

```bash
cd magpie-plugin && bun test
```

Latest verified suite: **133 pass, 0 fail** across 28 test files. Synthetic before/after benchmarks are stored under [`reports/performance-2026-12-23/`](reports/performance-2026-12-23/report.md).
