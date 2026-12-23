# FreeAPI-TH-AI-Gemini-Enterprise

<p align="center">
  <img src="https://img.shields.io/badge/Runtime-Bun%201.3%2B%20(Native%20ESM)-f9f1e1?style=for-the-badge&logo=bun&logoColor=black" alt="Bun Runtime" />
  <img src="https://img.shields.io/badge/Magpie%20Tests-102%20Passed-success?style=for-the-badge" alt="Magpie Tests" />
  <img src="https://img.shields.io/badge/Protocol-OpenAI%20SSE-orange?style=for-the-badge" alt="Protocol" />
  <img src="https://img.shields.io/badge/Auth-Browser%20%2F%20Keychain%20%2F%20Paste-blue?style=for-the-badge" alt="Auth" />
  <img src="https://img.shields.io/badge/License-MIT-green?style=for-the-badge" alt="License" />
</p>

<p align="center">
  <strong>ภาษาไทย</strong> | <a href="README.en.md">English</a>
</p>

<p align="center">
  ปลั๊กอินสำหรับ <b>Magpie / OpenCode</b> เพื่อเชื่อมต่อ <b>Google Gemini Enterprise (TH-AI Passport)</b><br>
  เชื่อมต่อตรงเข้ากับ Google Discovery Engine ด้วย Web Standard APIs — <b>ไม่ต้องรัน Python daemon แยก</b>
</p>

> [!NOTE]
> การพัฒนาหลักอยู่ที่ [`magpie-plugin/`](magpie-plugin/) ส่วน Python bridge เดิม (`hermes_aipass/`) เก็บไว้เป็น **Legacy / Archive** ด้านล่างสำหรับอ้างอิง

---

## 🚀 Quick Start (เริ่มต้นใช้งานด่วน)

โปรเจกต์นี้ทำงานเป็น **Provider Plugin ของ Magpie** (ตัวจัดการโมเดลกลางสำหรับ AI coding agents อย่าง Antigravity, Claude Code, Codex, OpenCode ฯลฯ) ทำตาม 4 ขั้นตอนนี้เพื่อเริ่มใช้งาน:

### 1. ติดตั้ง Magpie (ถ้ายังไม่มี)
- ติดตั้งแอป **Magpie** (Desktop App / CLI) ให้เรียบร้อย จากนั้นตรวจเช็กใน Terminal ว่ามีคำสั่ง `magpie` พร้อมใช้งาน:
  ```bash
  magpie --version
  ```

### 2. โคลน Repo และติดตั้งปลั๊กอินเข้า Magpie
```bash
git clone https://github.com/newbiexM/FreeAPI-TH-AI-Gemini-Enterprise.git
cd FreeAPI-TH-AI-Gemini-Enterprise
magpie plugin add ./magpie-plugin
magpie plugin list --json
```

### 3. เข้าสู่ระบบ TH-AI Passport
เลือกวิธีใดวิธีหนึ่ง:
```bash
# วิธีที่ 1 (แนะนำ): ซิงก์ session อัตโนมัติจาก Browser CDP (:9222) หรือ macOS Keychain
magpie plugin login gemini-enterprise

# วิธีที่ 2: วาง Cookie header, คำสั่ง cURL หรือ JSON credential ด้วยตัวเอง
magpie plugin login gemini-enterprise api
```

### 4. เลือกโมเดลและเริ่มใช้งานใน Magpie
- เปิด **Magpie** (หรือรีสตาร์ทแอปหากเพิ่งติดตั้งปลั๊กอินครั้งแรก)
- เลือกโมเดลภายใต้ **Google Gemini Enterprise (TH-AI)** เช่น `Gemini 4 Carbon`, `Gemini 4 Neon`, `Gemini 4 Hydrogen`, `Gemini 4 Argon` หรือ `Gemini 3.8 Flash`
- หรือตั้งค่าผ่าน CLI ให้ agent ที่ต้องการ:
  ```bash
  magpie ls                                        # ดูรายชื่อ agent ที่ตรวจพบ
  magpie <agent> gemini-enterprise/gemini-4-argon  # เช่น magpie claude gemini-enterprise/gemini-4-argon
  ```

ดูรายละเอียดเพิ่มเติมของปลั๊กอินและตัวเลือกทั้งหมดได้ที่ [`magpie-plugin/README.md`](magpie-plugin/README.md)

---

## 🎯 โมเดลที่รองรับ (Model Matrix)

Prefix ที่ `normalizeModelId()` ตัดให้อัตโนมัติ: `freeapi-th-ai-gemini-enterprise/`, `freeapi/`, `th-ai/`, `gemini-enterprise/`, `aipass-gemini-enterprise/`, `gemini/`, `aipass/`.

| Model ID | ชื่อที่แสดง (Display Name) | Thinking Levels | Context Window |
| :--- | :--- | :--- | :---: |
| `gemini-4-carbon` | **Gemini 4 Carbon** | `low`, `medium`, `high` | 1,048,576 |
| `gemini-4-neon` | **Gemini 4 Neon** | `low`, `medium`, `high`, `max` | 1,048,576 |
| `gemini-4-hydrogen` | **Gemini 4 Hydrogen** | `low`, `medium`, `high`, `max` | 1,048,576 |
| `gemini-4-argon` | **Gemini 4 Argon** | `low`, `medium`, `high` | 1,048,576 |
| `gemini-3.8-flash` | **Gemini 3.8 Flash** *(Default)* | `low`, `medium`, `high` | 1,048,576 |
| `gemini-3.5-flash` | **Gemini 3.5 Flash** | `low`, `medium`, `high` | 1,048,576 |
| `gemini-3.5-flash-lite` | **Gemini 3.5 Flash Lite** | `low`, `medium`, `high` | 1,048,576 |
| `gemini-3.1-pro-preview` | **Gemini 3.1 Pro Preview** | `low`, `medium`, `high`, `max` | 1,048,576 |

โมเดลใหม่ที่เปิดใช้งานบนหน้า Portal ของ TH-AI Passport จะถูกดึงผ่าน `fetchAvailableModels()` และรวมเข้ากับรายการอัตโนมัติ

---

## 🏗️ สถาปัตยกรรมปัจจุบัน (`magpie-plugin`)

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

---

## ✨ ความสามารถหลักและความเสถียร

- **Direct Discovery Engine Streaming**: แลก session cookie เป็น HS256 JWT ด้วย Web Crypto, สร้าง/ใช้ซ้ำ conversation, และ stream คำตอบผ่าน incremental UTF-8 JSON parser (`parseJsonStream`)
- **Generation-Scoped Auth & Cache Isolation**:
  - `updateAuth()` เก็บ JWT และ model cache ไว้เมื่อ credential เดิมไม่เปลี่ยน (แม้ลำดับ cookie key ต่างกัน)
  - เมื่อเปลี่ยนบัญชี `_generation` จะเพิ่มขึ้นเพื่อล้าง cache เดิมและแยก `SessionStore` ต่อ `(client, generation)` ผ่าน `WeakMap`
  - 401 refresh/retry ใน `_loadModels`, `_loadJwt`, `createConversation`, และ `sendStream` ตรวจ `generation === this._generation` เพื่อป้องกัน cross-account race
- **Single-Flight Concurrency & Non-Blocking Catalog**:
  - คำขอ JWT และ catalog ที่เข้ามาพร้อมกันจะแชร์ upstream call เดียว และยกเลิกแยกอิสระต่อผู้รอแต่ละราย
  - โมเดลที่รู้จักอยู่แล้ว (ผ่าน `normalizeModelId()` / `MODEL_PREFIXES`) ตอบได้ทันทีโดยไม่บล็อก response headers
- **Safe Streaming & Tool Parsing (`gateChars: 120`)**:
  - เมื่อ `no tools` หรือ `tool_choice: "none"` จะปิดการ parse tool (`parseTools: false`) ทันที
  - Incremental line-anchored code masking ป้องกัน code block (` ``` ` / `~~~`) และ inline code ไม่ให้ถูกตีความเป็น tool call
  - `StreamInterceptor` แยก `<thought>`/`<think>`/`<reasoning>` ออกจาก Markdown heading ปกติโดยไม่ซ้ำซ้อน
  - `sendStream()` ล้าง header timeout ทันทีเมื่อได้รับ response headers
- **Enterprise Tools Preserved**: คงค่าเริ่มต้น `toolsSpec` (`serverTools`) เพื่อให้ใช้งาน Discovery Engine data stores และ tools ได้ตามปกติ
- **Privacy-Safe Debugging**: `debugDump` บันทึกเฉพาะจำนวนนับ (ไม่เก็บข้อความคำตอบ) และ `RefusalDetected` ตัดข้อความดิบออกจาก error

---

## 📊 ผลทดสอบ Benchmark (Synthetic)

ทดสอบด้วย Bun `1.3.13` บน synthetic mock transport (`20` รอบหลัง warmup `20` รอบ) ดูรายละเอียดฉบับเต็มที่ [`magpie-plugin/reports/performance-2026-12-23/`](magpie-plugin/reports/performance-2026-12-23/report.md)

| สถานการณ์ (Scenario) | ก่อนปรับปรุง p50 / p95 (ms) | หลังปรับปรุง p50 / p95 (ms) | หมายเหตุ |
|---|---:|---:|---|
| SSE first text (adapter wait) | 23.358 / 25.956 | 0.042 / 0.091 | Non-blocking catalog path |
| JSON total (adapter wait) | 21.873 / 22.788 | 0.061 / 0.078 | Fast catalog path |
| JSON parser 1 MiB (16 KiB chunks) | 56.741 / 60.265 | 3.892 / 4.314 | Incremental cursor |
| Integration `cold` (n=20) | 76.621 / 84.988 | 53.23 / 59.62 | 0 errors |
| Integration `continued` (n=20) | 23.073 / 26.571 | 22.735 / 26.201 | catalog / jwt / create = **0** |
| Integration `parallel_2` (n=40) | 75.399 / 81.993 | 53.919 / 59.337 | catalog / jwt **40 → 20** |
| Integration `parallel_4` (n=80) | 77.1 / 84.668 | 53.948 / 56.707 | catalog / jwt **80 → 20** |
| 32 KiB stream w/ leading `` `x` `` (64 B chunks) | 157.59 (review repro) | 2.13 (`review-fixes`) | Incremental code masking |

> **หมายเหตุ:** ตัวเลขนี้วัดจาก local adapter, parser, caching และ concurrency บน synthetic transport ไม่ใช่ latency ของ Google upstream จริง

---

## 🧪 การทดสอบ (Testing & Verification)

```bash
cd magpie-plugin
bun test
```

ผลทดสอบล่าสุด: **102 pass, 0 fail** (948 `expect()` calls จาก 24 ไฟล์ทดสอบ)

คำสั่งรัน benchmark ซ้ำ:
```bash
mkdir -p /tmp/magpie-baseline-8b878c9
git archive 8b878c9 magpie-plugin | tar -x -C /tmp/magpie-baseline-8b878c9
bun magpie-plugin/scripts/benchmark.mjs /tmp/magpie-baseline-8b878c9/magpie-plugin 20
bun magpie-plugin/scripts/benchmark.mjs magpie-plugin 20
bun magpie-plugin/scripts/benchmark-integration.mjs /tmp/magpie-baseline-8b878c9/magpie-plugin 20
bun magpie-plugin/scripts/benchmark-integration.mjs magpie-plugin 20
```

---

## 🗄️ Legacy / Archive: Python Bridge (`hermes_aipass/`)

Python bridge daemon เดิม (`hermes_aipass/`, port `8792`) ถูก **เก็บเป็นคลังอ้างอิง (archived)** และไม่ได้เป็นเป้าหมายการพัฒนาหลักแล้ว ยังคงอยู่ใน repo เพื่อความเข้ากันได้กับผู้ใช้ Hermes CLI รุ่นเก่า

<details>
<summary>แสดงคำสั่งสำหรับ Legacy Python Bridge</summary>

```bash
# ติดตั้งและรัน legacy daemon
pip install -e .
freeapi-bridge --port 8792

# รัน legacy tests & type checks
python3 -m unittest discover tests
npx pyright
```

</details>

---

## 🙏 กิตติกรรมประกาศ (Acknowledgements)

ขอขอบคุณ [Chayawat Chommatchaya (Yeet2042)](https://github.com/Yeet2042) ผู้สร้างโปรเจกต์ต้นแบบ [hermes-aipass](https://github.com/Yeet2042/hermes-aipass) ที่เป็นรากฐานสำคัญของการเชื่อมต่อ Gemini Enterprise นี้

---

## 📄 สัญญาอนุญาต (License)

เผยแพร่ภายใต้สัญญาอนุญาต [MIT License](LICENSE)
