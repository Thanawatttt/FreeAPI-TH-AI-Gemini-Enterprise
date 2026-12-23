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
  <strong>ภาษาไทย</strong> | <a href="README.en.md">English</a>
</p>

<p align="center">
  ปลั๊กอินสำหรับ <b>Magpie / OpenCode</b> เพื่อเชื่อมต่อ <b>Google Gemini Enterprise (TH-AI Passport)</b><br>
  เชื่อมต่อตรงเข้ากับ Google Discovery Engine ด้วย Web Standard APIs — <b>ไม่ต้องรัน Python daemon แยก</b>
</p>

<p align="center">
  <a href="#-quick-start-เริ่มต้นใช้งานด่วน">Quick Start</a> •
  <a href="#-โมเดลที่รองรับ-model-matrix">โมเดลที่รองรับ</a> •
  <a href="#-การตั้งค่าและตัวแปรแวดล้อม-configuration">ตัวแปรแวดล้อม</a> •
  <a href="#-สถาปัตยกรรมปัจจุบัน-magpie-plugin">สถาปัตยกรรม</a> •
  <a href="#-การแก้ปัญหาเบื้องต้น-troubleshooting">Troubleshooting</a> •
  <a href="#-การทดสอบ-testing--verification">การทดสอบ</a>
</p>

> ปลั๊กอิน Magpie ใน [`magpie-plugin/`](magpie-plugin/) คือโปรเจกต์หลัก ใช้ Bun และไม่ต้องติดตั้ง Python dependencies

---

## 🚀 Quick Start (เริ่มต้นใช้งานด่วน)

โปรเจกต์นี้ทำงานเป็น **Provider Plugin ของ Magpie** (ตัวจัดการโมเดลกลางสำหรับ AI coding agents อย่าง Antigravity, Claude Code, Codex, OpenCode ฯลฯ) ทำตาม 4 ขั้นตอนนี้เพื่อเริ่มใช้งาน:

### 1. ติดตั้ง Magpie (ถ้ายังไม่มี)
- ติดตั้งแอป **Magpie** (Desktop App / CLI) ให้เรียบร้อย จากนั้นตรวจเช็กใน Terminal ว่ามีคำสั่ง `magpie` พร้อมใช้งาน:
  ```bash
  magpie --version
  ```

### 2. โคลน Repo และติดตั้งปลั๊กอินด้วยคำสั่งเดียว
```bash
git clone https://github.com/newbiexM/FreeAPI-TH-AI-Gemini-Enterprise.git
cd FreeAPI-TH-AI-Gemini-Enterprise
bun ./magpie-plugin/bin/install.mjs
magpie plugin list --json
```

### 3. เข้าสู่ระบบ TH-AI Passport
เลือกวิธีใดวิธีหนึ่ง:
```bash
# วิธีที่ 1 (แนะนำ): เปิด browser ที่ตรวจพบอัตโนมัติ แล้วล็อกอิน TH-AI Passport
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

รองรับ Chrome, Brave, Edge, Chromium, Arc, Vivaldi และ Opera บน macOS, Linux และ Windows โดยอัตโนมัติ หากตรวจไม่พบ Chromium browser ระบบจะเปิด browser เริ่มต้นและแสดงวิธีวาง Cookie/cURL ผ่าน `magpie plugin login gemini-enterprise api` ดูรายละเอียดเพิ่มเติมที่ [`magpie-plugin/README.md`](magpie-plugin/README.md)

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

## ⚙️ การตั้งค่าและตัวแปรแวดล้อม (Configuration)

| ตัวแปร (Env Var) | ค่าเริ่มต้น | คำอธิบาย |
| :--- | :---: | :--- |
| `AIPASS_BROWSER_PATH` | *(ตรวจจับอัตโนมัติ)* | กำหนด path ของ Chromium browser executable เอง (เช่น `/usr/bin/google-chrome` หรือ `C:\...\chrome.exe`) |
| `AIPASS_BROWSER_APP` | *(ตรวจจับอัตโนมัติ)* | กำหนดชื่อแอป browser เอง (เช่น `Arc`, `Brave Browser`, `chrome.exe`) |
| `GE_DEBUG` | ปิด (`unset`) | ตั้งเป็น `1` เพื่อบันทึกข้อมูล debug ลง `~/.config/magpie/` แบบ privacy-safe (เก็บเฉพาะจำนวนนับ ไม่เก็บข้อความคำตอบ) |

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

### 🛠️ โครงสร้างโปรเจกต์ (Project Structure)

```text
magpie-plugin/
├── index.mjs                 # Entry point ของปลั๊กอิน Magpie และตัวจัดการ generation-scoped SessionStore
├── bin/install.mjs           # Script ติดตั้งแบบ idempotent ลง ~/.config/magpie/plugins.json
├── src/
│   ├── auth.mjs              # ตัวแปลง Cookie / cURL / JSON credential และตัวอ่าน Keychain
│   ├── auth-flow.mjs         # OAuth/CDP browser detection ข้ามแพลตฟอร์มและการยืนยัน session
│   ├── discovery-engine.mjs  # Client หลักสำหรับ Google Discovery Engine (JWT, Session, Stream)
│   ├── openai.mjs            # Adapter แปลง OpenAI Chat Completions (SSE / JSON, retry & abort)
│   ├── models.mjs            # Catalog โมเดล, prefix normalization และ background discovery
│   ├── prompting.mjs         # การจัดรูป prompt, pruning tool output และ policy sanitization
│   ├── sessions.mjs          # LRU prefix-fingerprint cache สำหรับใช้ session ซ้ำ
│   ├── queue.mjs             # Per-session FIFO queue พร้อมรองรับ AbortSignal
│   ├── streaming.mjs         # StreamInterceptor แยก thought, content และ tool_calls
│   ├── tool-catalog.mjs      # ย่อ schema ของ tool และ validate พารามิเตอร์
│   └── debug.mjs             # Privacy-safe debug logger (ทำงานเมื่อตั้ง GE_DEBUG=1)
└── tests/                    # ชุดทดสอบอัตโนมัติ (28 ไฟล์, 133 tests)
```

---

## ✨ ความสามารถหลักและความเสถียร

- **Direct Discovery Engine Streaming**: แลก session cookie เป็น HS256 JWT ด้วย Web Crypto, สร้าง/ใช้ซ้ำ conversation, และ stream คำตอบผ่าน incremental UTF-8 JSON parser (`parseJsonStream`)
- **Generation-Scoped Auth & Cache Isolation**:
  - `updateAuth()` เก็บ JWT และ model cache ไว้เมื่อ credential เดิมไม่เปลี่ยน (แม้ลำดับ cookie key ต่างกัน)
  - เมื่อเปลี่ยนบัญชี `_generation` จะเพิ่มขึ้นเพื่อล้าง cache เดิมและแยก `SessionStore` ต่อ `(client, generation)` ผ่าน `WeakMap`
  - 401 refresh/retry ใน `_loadModels`, `_loadJwt`, `createConversation`, และ `sendStream` ตรวจและซิงค์ `generation` เพื่อป้องกัน cross-account race และให้ retry ทำงานต่อได้ถูกต้อง
- **Single-Flight Concurrency & Non-Blocking Catalog**:
  - คำขอ JWT และ catalog ที่เข้ามาพร้อมกันจะแชร์ upstream call เดียว และยกเลิกแยกอิสระต่อผู้รอแต่ละราย
  - โมเดลที่รู้จักอยู่แล้ว (ผ่าน `normalizeModelId()` / `MODEL_PREFIXES`) ตอบได้ทันทีโดยไม่บล็อก response headers
- **Safe Streaming & Tool Parsing (`gateChars: 120`)**:
  - เมื่อ `no tools` หรือ `tool_choice: "none"` จะปิดการ parse tool (`parseTools: false`) ทันที
  - Incremental line-anchored code masking ป้องกัน code block (` ``` ` / `~~~`) และ inline code ไม่ให้ถูกตีความเป็น tool call พร้อมรักษา opening fence หลัง `<tool_call>`
  - `StreamInterceptor` แยก `<thought>`/`<think>`/`<reasoning>` ออกจาก Markdown heading ปกติโดยไม่ซ้ำซ้อน
  - `sendStream()` ล้าง header timeout ทันทีเมื่อได้รับ response headers และการยกเลิก stream ไม่ลบ session context เดิม
- **Enterprise Tools Preserved**: คงค่าเริ่มต้น `toolsSpec` (`serverTools`) เพื่อให้ใช้งาน Discovery Engine data stores และ tools ได้ตามปกติ
- **Privacy-Safe Debugging**: `debugDump` บันทึกเฉพาะจำนวนนับ (ไม่เก็บข้อความคำตอบ) และ `RefusalDetected` ตัดข้อความดิบออกจาก error

---

## 🩺 การแก้ปัญหาเบื้องต้น (Troubleshooting)

| อาการที่พบ | สาเหตุที่เป็นไปได้ | วิธีแก้ไข |
| :--- | :--- | :--- |
| **`magpie plugin login` ไม่เปิด browser** | ตรวจไม่พบ Chromium browser ใน path มาตรฐาน | ตั้ง `AIPASS_BROWSER_PATH` หรือ `AIPASS_BROWSER_APP` แล้วรันใหม่ หรือใช้วิธี `magpie plugin login gemini-enterprise api` เพื่อวาง Cookie/cURL |
| **ได้ error `401` หรือ session หมดอายุ** | Cookie จาก TH-AI Passport หมดอายุและ refresh ไม่ผ่าน | รัน `magpie plugin login gemini-enterprise` เพื่อซิงก์ session ใหม่อีกครั้ง |
| **ไม่เห็นปลั๊กอินหลังรัน `install.mjs`** | Magpie ยังใช้ cache เดิมก่อนติดตั้ง | รีสตาร์ทแอป Magpie และตรวจด้วย `magpie plugin list --json` |
| **ต้องการตรวจสอบปัญหาเชิงลึก** | ต้องการดูโครงสร้าง request/tool count | รัน Magpie พร้อมตั้ง `GE_DEBUG=1` เพื่อเปิด privacy-safe debug log |

---

## 📊 ผล Benchmark (Synthetic, Bun 1.3.13)

รัน 50 samples (prewarm/first-turn 20 samples) หลัง warmup 20 รอบ โดยใช้ mock transport ในเครื่อง ไม่ได้วัด latency ของ Google upstream

| Scenario | ก่อน p50 / p95 / max | หลัง p50 / p95 / max | ผล |
|---|---:|---:|---|
| Fingerprint 60 messages (ms) | 0.134 / 0.159 / 0.175 | 0.077 / 0.127 / 0.164 | ลด p50 43% |
| Catalog 80 tools (ms) | 0.317 / 0.439 / 1.499 | 0.083 / 0.094 / 0.095 | ลด p50 74% |
| Refusal gate ก่อนปล่อยข้อความ (4-char chunks) | 120 / 120 / 120 chars | 36 / 36 / 36 chars | ปล่อยได้เร็วขึ้น 70% |
| First turn เมื่อ prewarm แล้ว (ms) | 21.102 / 24.816 / 25.301 | 7.233 / 9.484 / 10.069 | upstream calls 3 → 1 |
| Cold first turn (ms) | 19.850 / 24.545 / 25.661 | 19.739 / 22.653 / 26.739 | ไม่มี regression ชัดเจน |

Concurrent catalog: 4 callers ใช้ upstream request เดียวทั้งก่อนและหลัง แสดงว่า single-flight behavior คงเดิม

---

## 🧪 การทดสอบ (Testing & Verification)

```bash
cd magpie-plugin
bun test
```

ผลทดสอบล่าสุด: **133 pass, 0 fail** จาก 28 ไฟล์ทดสอบ

คำสั่งรัน benchmark ซ้ำจาก Git root:
```bash
mkdir -p /tmp/magpie-baseline
git archive f851547 magpie-plugin | tar -x -C /tmp/magpie-baseline
(cd magpie-plugin && bun scripts/benchmark.mjs /tmp/magpie-baseline/magpie-plugin 50)
(cd magpie-plugin && bun scripts/benchmark.mjs . 50)
```

---

## 🙏 กิตติกรรมประกาศ (Acknowledgements)

ขอขอบคุณ [Chayawat Chommatchaya (Yeet2042)](https://github.com/Yeet2042) ผู้สร้างโปรเจกต์ต้นแบบ [hermes-aipass](https://github.com/Yeet2042/hermes-aipass) ที่เป็นรากฐานสำคัญของการเชื่อมต่อ Gemini Enterprise นี้

---

## 📄 สัญญาอนุญาต (License)

เผยแพร่ภายใต้สัญญาอนุญาต [MIT License](LICENSE)
