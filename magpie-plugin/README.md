# opencode-gemini-enterprise-auth

Native **Magpie / OpenCode** provider plugin for **Google Gemini Enterprise (TH-AI Passport)** powered directly by Google Discovery Engine (`widgetCreateSession` + `widgetStreamAssist`).

Runs 100% inside Magpie's Bun runtime — **no Python bridge daemon required**.

## Features

- **Direct Discovery Engine Streaming**: XSRF → HS256 JWT (Web Crypto) → `widgetStreamAssist` incremental JSON stream parser
- **Real-time OpenAI SSE**: Streams `delta.content`, `delta.reasoning_content`, and `delta.tool_calls`
- **Tool-Call Framing & Parsing**: Supports `<tool_call>{...}</tool_call>` and `@@HERMES_TOOL_CALL@@` sentinel protocols
- **Reasoning / Thought Separation**: Splits `<thought>`/`<think>`/`<reasoning>` and `**Thinking**` blocks into `reasoning_content`
- **Session Reuse**: In-memory LRU prefix-fingerprint cache for multi-turn delta prompts
- **Hybrid Authentication**: Browser CDP auto-sync (port `9222`), macOS Keychain migration fallback (`hermes-aipass-auth`), or manual paste (Cookie header / cURL / JSON)

## Install in Magpie

```bash
magpie plugin add ./magpie-plugin
magpie plugin list --json
```

## Sign In

```bash
# Option 1: Auto-sync from browser CDP (:9222) or existing macOS Keychain
magpie plugin login gemini-enterprise

# Option 2: Paste Cookie header, cURL command, or JSON credential
magpie plugin login gemini-enterprise api
```

## Supported Models

- `gemini-4-argon` (default thinking: `high`)
- `gemini-3.8-flash` (default thinking: `low`)
- `gemini-3.5-flash` (default thinking: `low`)
- `gemini-3.5-flash-lite` (default thinking: `low`)
- `gemini-3.1-pro-preview` (default thinking: `medium`)

## Development & Tests

```bash
cd magpie-plugin && bun test
```
