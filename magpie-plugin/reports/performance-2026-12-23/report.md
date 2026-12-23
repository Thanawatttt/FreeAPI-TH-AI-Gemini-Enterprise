# Magpie benchmark report

Baseline source: Git `f851547` (before the takeover changes). Optimized source: this working tree. Both runs used Bun `1.3.13`, 20 warmup rounds, and 50 measured samples (20 samples for the first-turn scenarios). The transport is synthetic and local; these results do not represent Google upstream or UI latency.

| Scenario | Before p50 / p95 / max | After p50 / p95 / max | Observation |
|---|---:|---:|---|
| Fingerprint 60 messages (ms) | 0.134 / 0.159 / 0.175 | 0.086 / 0.154 / 0.166 | Warm-turn repeated fingerprint work fell 36% at p50. |
| Catalog 80 tools (ms) | 0.317 / 0.439 / 1.499 | 0.087 / 0.104 / 0.108 | Cached tool text fell 73% at p50. |
| Refusal gate first output (4-char chunks) | 120 / 120 / 120 chars | 36 / 36 / 36 chars | Gate releases ordinary text after 36 chars. Refusal detection and chunk-invariance tests pass. |
| Cold first turn with 5 ms synthetic upstream delay (ms) | 19.850 / 24.545 / 25.661 | 19.665 / 22.601 / 25.345 | No material p50 regression. |
| First turn after prewarm (ms) | 21.102 / 24.816 / 25.301 | 7.094 / 9.754 / 9.911 | Prewarm reduced the turn from 3 upstream calls to 1. Baseline did not support prewarm. |

Concurrent catalog calls remained single-flight: 4 callers used 1 upstream request both before and after. The benchmark also retained the adapter, parser, and concurrent catalog cases in the raw JSON.

Raw output: [`before.json`](before.json) and [`after.json`](after.json).

Reproduce from the Git root while `f851547` is available locally:

```bash
mkdir -p /tmp/magpie-baseline
 git archive f851547 magpie-plugin | tar -x -C /tmp/magpie-baseline
(cd magpie-plugin && bun scripts/benchmark.mjs /tmp/magpie-baseline/magpie-plugin 50)
(cd magpie-plugin && bun scripts/benchmark.mjs . 50)
```

## Verification

The full suite passed with 127 tests across 28 files in Bun `1.3.13`. Coverage includes warm-session expiry, account-switch isolation, stream truncation/error framing, retry caps, same-session queuing, long-turn prefix reuse, tool-call repair, cross-platform login detection, cache bounds, and installer idempotency.

Benchmarks are synthetic; actual Google latency, browser-host behavior on Windows/Linux, and a live TH-AI Passport login were not measured in this run.
