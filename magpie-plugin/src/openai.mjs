/**
 * OpenAI Chat Completions adapter backed by DiscoveryEngineClient,
 * StreamInterceptor, and SessionStore.
 */

import { randomUUID } from "node:crypto"
import { resolveModel } from "./models.mjs"
import {
  bootstrapPrompt,
  deltaPrompt,
  extractToolNames,
  isRefusalText,
  sanitizeSafetyText,
} from "./prompting.mjs"
import { RefusalDetected, StreamInterceptor } from "./streaming.mjs"
import { validateCall } from "./tool-catalog.mjs"
import { debugDump } from "./debug.mjs"
import { SessionQueue } from "./queue.mjs"

const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504])
const DEFAULT_HEARTBEAT_MS = 15000
const DEFAULT_RETRY_DELAY_MS = 1000
const DEFAULT_MAX_RETRIES = 2

/** @type {WeakMap<object, SessionQueue>} */
const sessionQueues = new WeakMap()

function queueFor(sessions) {
  let q = sessionQueues.get(sessions)
  if (!q) {
    q = new SessionQueue()
    sessionQueues.set(sessions, q)
  }
  return q
}

function estimateTokens(text) {
  const s = String(text || "")
  return s.length === 0 ? 0 : Math.ceil(s.length / 3.5)
}

function buildUsage(promptText, completionText) {
  const prompt_tokens = estimateTokens(promptText)
  const completion_tokens = estimateTokens(completionText)
  return { prompt_tokens, completion_tokens, total_tokens: prompt_tokens + completion_tokens }
}

function isRetryableError(err) {
  const status = Number(err?.status)
  return RETRYABLE_STATUSES.has(status)
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason || new Error("Aborted"))
    const onAbort = () => {
      clearTimeout(timer)
      reject(signal.reason || new Error("Aborted"))
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener?.("abort", onAbort)
      resolve()
    }, ms)
    signal?.addEventListener?.("abort", onAbort, { once: true })
  })
}

function formatSseEvent(payload) {
  return `data: ${JSON.stringify(payload)}\n\n`
}

function makeCompletionId() {
  return `chatcmpl-${randomUUID().replace(/-/g, "").slice(0, 24)}`
}

/**
 * Handle an OpenAI-compatible `POST /v1/chat/completions` request.
 * @param {Request} request
 * @param {{ client: import('./discovery-engine.mjs').DiscoveryEngineClient, sessions: import('./sessions.mjs').SessionStore }} deps
 * @returns {Promise<Response>}
 */
export async function handleChatCompletions(
  request,
  {
    client,
    sessions,
    heartbeatMs = DEFAULT_HEARTBEAT_MS,
    retryDelayMs = DEFAULT_RETRY_DELAY_MS,
    maxRetries = DEFAULT_MAX_RETRIES,
  }
) {
  let body
  try {
    body = await request.json()
  } catch {
    return Response.json(
      { error: { message: "Invalid JSON request body", type: "invalid_request_error" } },
      { status: 400 }
    )
  }

  const messages = Array.isArray(body?.messages) ? body.messages : []
  if (messages.length === 0) {
    return Response.json(
      { error: { message: "messages must be a non-empty array", type: "invalid_request_error" } },
      { status: 400 }
    )
  }

  const catalog = typeof client?.fetchAvailableModels === "function"
    ? await client.fetchAvailableModels()
    : undefined
  const model = resolveModel(body?.model || "", catalog)
  const tools = Array.isArray(body?.tools) ? body.tools : []
  const allowedTools = extractToolNames(tools)
  const isStream = Boolean(body?.stream)
  const explicitSession =
    request.headers.get("x-session-id") ||
    request.headers.get("x-conversation-id") ||
    body?.user ||
    null

  const sessionKey = sessions.deriveKey(messages, explicitSession)
  const completionId = makeCompletionId()
  const created = Math.floor(Date.now() / 1000)
  const queue = queueFor(sessions)

  if (!isStream) {
    return queue.run(sessionKey, () => {
      const prepared = sessions.prepare(sessionKey, messages, model.id)
      const basePrompt = prepared.isBootstrap
        ? bootstrapPrompt(messages, tools)
        : deltaPrompt(prepared.tailMessages, tools)
      return handleNonStreaming({
        client,
        sessions,
        sessionKey,
        conversationId: prepared.conversationId || "",
        prompt: basePrompt,
        modelId: model.id,
        messages,
        allowedTools,
        tools,
        completionId,
        created,
        signal: request.signal,
        retryDelayMs,
        maxRetries,
      })
    })
  }

  return handleStreaming({
    client,
    sessions,
    queue,
    sessionKey,
    modelId: model.id,
    messages,
    allowedTools,
    tools,
    completionId,
    created,
    signal: request.signal,
    heartbeatMs,
    retryDelayMs,
    maxRetries,
  })
}

const NO_CALL_ERROR = "[gemini-enterprise: no valid tool call after repair attempt"

function repairPrompt(reasons) {
  const why = reasons.length > 0 ? reasons.join("; ") : "the reply was empty"
  return (
    `Your previous reply was invalid: ${why}.\n` +
    "Reply again now with ONLY one or more valid tool calls in exactly this form, using tool names and " +
    "required arguments from the tool list:\n" +
    '<tool_call>{"name":"tool_name","arguments":{}}</tool_call>\n' +
    "If no tool is needed, give the final answer in plain text instead."
  )
}

/**
 * Run one model turn (with refusal retry + one tool-call repair pass), reporting through `sink`.
 * sink: { thought(s), text(s), calls(arr), started() }
 * @returns {Promise<string>} active Discovery Engine session name
 */
async function generate({
  client,
  conversationId,
  prompt,
  tools,
  allowedTools,
  signal,
  sink,
  retryDelayMs = DEFAULT_RETRY_DELAY_MS,
  maxRetries = DEFAULT_MAX_RETRIES,
}) {
  const validate = (name, args) => validateCall(name, args, tools)
  const hasTools = tools.length > 0

  const pass = async (convId, text) => {
    const interceptor = new StreamInterceptor({
      allowedTools: allowedTools.size > 0 ? allowedTools : null,
      validate: hasTools ? validate : null,
      gateChars: 120,
    })
    let session = convId
    let calls = 0
    let content = ""
    let thoughtAcc = ""
    const apply = (out) => {
      if (out.thought) { thoughtAcc += out.thought; sink.thought(out.thought) }
      if (out.text) { content += out.text; sink.text(out.text) }
      if (out.toolCalls.length > 0) { calls += out.toolCalls.length; sink.calls(out.toolCalls) }
    }
    for await (const { text: chunk, sessionName } of client.sendStream(convId, text, {
      signal,
      serverTools: hasTools && process.env.GE_DISABLE_SERVER_TOOLS === "1" ? false : undefined,
    })) {
      session = sessionName || session
      apply(interceptor.feedWithGate(chunk, isRefusalText))
    }
    apply(interceptor.finish())
    // Gemini web replies often look like "**Header**\nanswer" with no blank line; the thought
    // heuristic then swallows the whole reply. If nothing else came out, the "thought" IS the reply.
    if (calls === 0 && !content.trim() && thoughtAcc.trim()) {
      const promoted = new StreamInterceptor({
        allowedTools: allowedTools.size > 0 ? allowedTools : null,
        validate: hasTools ? validate : null,
        noThought: true,
      })
      const body = thoughtAcc.replace(/^\s*\*\*.+?\*\*\s*\n+/s, "")
      const a = promoted.feed(body)
      const b = promoted.finish()
      apply({ thought: "", text: a.text + b.text, toolCalls: [...a.toolCalls, ...b.toolCalls] })
      interceptor.rejected.push(...promoted.rejected)
    }
    debugDump("pass", {
      promptChars: text.length,
      toolCount: tools.length,
      toolNames: tools.map((t) => t?.function?.name),
      rawReply: interceptor.raw,
      calls,
      rejected: interceptor.rejected,
    })
    return { session, calls, content, rejected: interceptor.rejected }
  }

  const runPassWithRetry = async (convId, text) => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await pass(convId, text)
      } catch (err) {
        if (attempt < maxRetries && isRetryableError(err) && !sink.started()) {
          await sleep(retryDelayMs * (attempt + 1), signal)
          continue
        }
        throw err
      }
    }
  }

  let session = conversationId
  let result
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      result = await runPassWithRetry(
        attempt === 1 ? conversationId : "",
        attempt === 1 ? prompt : sanitizeSafetyText(prompt)
      )
      break
    } catch (err) {
      if (err instanceof RefusalDetected && attempt === 1 && !sink.started()) continue
      throw err
    }
  }
  session = result.session || session

  if (hasTools && result.calls === 0 && (result.rejected.length > 0 || !result.content.trim())) {
    const second = await runPassWithRetry(session, repairPrompt(result.rejected))
    session = second.session || session
    if (second.calls === 0 && !second.content.trim()) {
      const reasons = [...result.rejected, ...second.rejected]
      sink.text(`${NO_CALL_ERROR}${reasons.length ? `: ${reasons.join("; ")}` : " (empty reply)"}. Set GE_DEBUG=1 to capture the raw reply]`)
    }
  }
  return session
}

function buildAssistantMessage(text, thought, calls) {
  /** @type {Record<string, any>} */
  const m = { role: "assistant", content: text || (calls.length > 0 ? null : "") }
  if (thought) m.reasoning_content = thought
  if (calls.length > 0) m.tool_calls = calls.map(({ index: _i, ...rest }) => rest)
  return m
}

async function handleNonStreaming({
  client, sessions, sessionKey, conversationId, prompt, modelId, messages,
  allowedTools, tools, completionId, created, signal, retryDelayMs, maxRetries,
}) {
  let text = ""
  let thought = ""
  const calls = []
  let session
  try {
    session = await generate({
      client, conversationId, prompt, tools, allowedTools, signal, retryDelayMs, maxRetries,
      sink: {
        thought: (s) => { thought += s },
        text: (s) => { text += s },
        calls: (c) => { calls.push(...c) },
        started: () => Boolean(text || thought || calls.length),
      },
    })
  } catch (err) {
    return Response.json(
      { error: { message: String(err?.message || err), type: "upstream_error" } },
      { status: err?.status || 502 }
    )
  }

  const assistantMessage = buildAssistantMessage(text, thought, calls)
  if (session) {
    sessions.complete(sessionKey, {
      conversationId: session, model: modelId, requestMessages: messages, responseMessage: assistantMessage,
    })
  }
  const completionText = `${thought}${text}${calls.length ? JSON.stringify(calls) : ""}`
  return Response.json({
    id: completionId,
    object: "chat.completions",
    created,
    model: modelId,
    choices: [{ index: 0, message: assistantMessage, finish_reason: calls.length > 0 ? "tool_calls" : "stop" }],
    usage: buildUsage(prompt, completionText),
  })
}

function handleStreaming({
  client, sessions, queue, sessionKey, modelId, messages,
  allowedTools, tools, completionId, created, signal, heartbeatMs, retryDelayMs, maxRetries,
}) {
  const encoder = new TextEncoder()
  const stream = new ReadableStream({
    async start(controller) {
      const sendDelta = (delta, finishReason = null) => {
        controller.enqueue(encoder.encode(formatSseEvent({
          id: completionId, object: "chat.completion.chunk", created, model: modelId,
          choices: [{ index: 0, delta, finish_reason: finishReason }],
        })))
      }
      let roleSent = false
      const ensureRole = () => {
        if (!roleSent) { roleSent = true; sendDelta({ role: "assistant" }) }
      }
      let text = ""
      let thought = ""
      const calls = []
      const heartbeat = heartbeatMs > 0
        ? setInterval(() => {
            try {
              controller.enqueue(encoder.encode(": keepalive\n\n"))
            } catch {}
          }, heartbeatMs)
        : null
      try {
        await queue.run(sessionKey, async () => {
          const prepared = sessions.prepare(sessionKey, messages, modelId)
          const prompt = prepared.isBootstrap
            ? bootstrapPrompt(messages, tools)
            : deltaPrompt(prepared.tailMessages, tools)
          const session = await generate({
            client,
            conversationId: prepared.conversationId || "",
            prompt,
            tools,
            allowedTools,
            signal,
            retryDelayMs,
            maxRetries,
            sink: {
              thought: (s) => { ensureRole(); thought += s; sendDelta({ reasoning_content: s }) },
              text: (s) => { ensureRole(); text += s; sendDelta({ content: s }) },
              calls: (c) => { ensureRole(); calls.push(...c); sendDelta({ tool_calls: c }) },
              started: () => roleSent,
            },
          })
          ensureRole()
          sendDelta({}, calls.length > 0 ? "tool_calls" : "stop")
          const completionText = `${thought}${text}${calls.length ? JSON.stringify(calls) : ""}`
          controller.enqueue(encoder.encode(formatSseEvent({
            id: completionId,
            object: "chat.completion.chunk",
            created,
            model: modelId,
            choices: [],
            usage: buildUsage(prompt, completionText),
          })))
          controller.enqueue(encoder.encode("data: [DONE]\n\n"))
          if (session) {
            sessions.complete(sessionKey, {
              conversationId: session, model: modelId, requestMessages: messages,
              responseMessage: buildAssistantMessage(text, thought, calls),
            })
          }
        })
      } catch (err) {
        ensureRole()
        sendDelta({ content: `\n[gemini-enterprise error: ${String(err?.message || err)}]` })
        sendDelta({}, "stop")
        controller.enqueue(encoder.encode("data: [DONE]\n\n"))
      } finally {
        if (heartbeat) clearInterval(heartbeat)
        controller.close()
      }
    },
  })
  return new Response(stream, {
    status: 200,
    headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache", Connection: "keep-alive" },
  })
}
