/**
 * Direct Google Discovery Engine (Vertex AI Search) client for Gemini Enterprise.
 * Uses only Web Standard APIs (fetch, crypto.subtle, TextDecoder).
 */

import {
  buildCookieHeader,
  DEFAULT_CSESIDX,
  DEFAULT_TENANT_ID,
} from "./auth.mjs"

export const DISCOVERY_ENGINE_BASE =
  "https://content-us-discoveryengine.googleapis.com/v1alpha/locations/us"
export const AUTH_PORTAL_BASE = "https://vertexaisearch.cloud.google"
export const API_CLIENT_HEADER = "gemini-enterprise-classic/1.0.0"
export const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) " +
  "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36"

const DEFAULT_DATA_STORES = [
  "collections/default_collection/dataStores/canva_mcp_data",
  "collections/default_collection/dataStores/citizen-announcement_1793980447630",
  "collections/default_collection/dataStores/google-sheets_mcp_data",
]

export class ProtocolError extends Error {
  /**
   * @param {string} message
   * @param {{ status?: number }} [opts]
   */
  constructor(message, { status } = {}) {
    super(message)
    this.name = "ProtocolError"
    this.status = status
  }
}

/**
 * Base64url encode bytes without padding.
 * @param {Uint8Array} bytes
 * @returns {string}
 */
export function b64uEncode(bytes) {
  let binary = ""
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

/**
 * Base64url decode string into bytes.
 * @param {string} input
 * @returns {Uint8Array}
 */
export function b64uDecode(input) {
  let s = String(input || "").replace(/-/g, "+").replace(/_/g, "/")
  while (s.length % 4 !== 0) s += "="
  const binary = atob(s)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i)
  }
  return out
}

/**
 * Sign an HS256 JWT using Web Crypto HMAC-SHA256.
 * @param {string} xsrfToken - base64url encoded HMAC secret
 * @param {string} keyId
 * @param {string} csesidx
 * @param {number} [nowSec]
 * @returns {Promise<string>}
 */
export async function signHs256Jwt(
  xsrfToken,
  keyId,
  csesidx,
  nowSec = Math.floor(Date.now() / 1000)
) {
  const enc = new TextEncoder()
  const keyBytes = b64uDecode(xsrfToken)
  const header = { alg: "HS256", typ: "JWT", kid: keyId }
  const payload = {
    iss: AUTH_PORTAL_BASE,
    aud: "https://content-us-discoveryengine.googleapis.com",
    sub: `csesidx/${csesidx}`,
    iat: nowSec,
    exp: nowSec + 300,
    nbf: nowSec,
  }
  const hEnc = b64uEncode(enc.encode(JSON.stringify(header)))
  const pEnc = b64uEncode(enc.encode(JSON.stringify(payload)))
  const signingInput = `${hEnc}.${pEnc}`
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  )
  const sigBuf = await crypto.subtle.sign(
    "HMAC",
    cryptoKey,
    enc.encode(signingInput)
  )
  return `${signingInput}.${b64uEncode(new Uint8Array(sigBuf))}`
}

/**
 * Incrementally extract complete top-level JSON objects from a chunked string stream
 * (handles Google's streaming JSON array format: `[{...},\n{...}]`).
 * @param {ReadableStream<Uint8Array>} body
 * @returns {AsyncGenerator<Record<string, any>, void, unknown>}
 */
export async function* parseJsonStream(body) {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""

  const drainObjects = () => {
    /** @type {Record<string, any>[]} */
    const objects = []
    while (true) {
      // Strip leading array brackets, whitespace, commas, or XSSI prefix
      buffer = buffer.replace(/^[\s\[,\]]+/, "")
      if (!buffer) break
      if (buffer[0] !== "{") {
        const nextBrace = buffer.indexOf("{")
        if (nextBrace < 0) {
          buffer = ""
          break
        }
        buffer = buffer.slice(nextBrace)
      }

      let depth = 0
      let inString = false
      let escaped = false
      let endIdx = -1

      for (let i = 0; i < buffer.length; i++) {
        const ch = buffer[i]
        if (inString) {
          if (escaped) {
            escaped = false
          } else if (ch === "\\") {
            escaped = true
          } else if (ch === '"') {
            inString = false
          }
          continue
        }
        if (ch === '"') {
          inString = true
        } else if (ch === "{") {
          depth++
        } else if (ch === "}") {
          depth--
          if (depth === 0) {
            endIdx = i
            break
          }
        }
      }

      if (endIdx < 0) break // need more data
      const slice = buffer.slice(0, endIdx + 1)
      buffer = buffer.slice(endIdx + 1)
      try {
        const parsed = JSON.parse(slice)
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          objects.push(parsed)
        }
      } catch {
        // skip malformed object fragment
      }
    }
    return objects
  }

  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      if (value) {
        buffer += decoder.decode(value, { stream: true })
        for (const obj of drainObjects()) {
          yield obj
        }
      }
    }
    buffer += decoder.decode()
    for (const obj of drainObjects()) {
      yield obj
    }
  } finally {
    reader.releaseLock()
  }
}

function isAuthErrorMessage(msg) {
  return (
    msg.includes("INVALID_CSESIDX") ||
    msg.includes("MISSING_COOKIES") ||
    msg.includes("HTTP 401") ||
    msg.includes("HTTP 403")
  )
}

export class DiscoveryEngineClient {
  /**
   * @param {Object} opts
   * @param {import('./auth.mjs').AuthState} opts.auth
   * @param {() => Promise<import('./auth.mjs').AuthState | null>} [opts.refreshAuth]
   * @param {typeof fetch} [opts.fetchImpl]
   * @param {string[]} [opts.dataStores]
   * @param {number} [opts.timeoutMs]
   */
  constructor({
    auth,
    refreshAuth,
    fetchImpl = fetch,
    dataStores = DEFAULT_DATA_STORES,
    timeoutMs = 60_000,
  }) {
    this.auth = auth
    this.tenantId = auth?.tenant_id || DEFAULT_TENANT_ID
    this.csesidx = auth?.csesidx || DEFAULT_CSESIDX
    this.refreshAuth = refreshAuth
    this.fetchImpl = fetchImpl
    this.dataStores = dataStores
    this.timeoutMs = timeoutMs
    /** @type {{ token: string, expMs: number } | null} */
    this._cachedJwt = null
    /** @type {{ models: any[], expMs: number } | null} */
    this._cachedModels = null
  }

  /** @param {import('./auth.mjs').AuthState} next */
  updateAuth(next) {
    this.auth = next
    if (next.csesidx) this.csesidx = next.csesidx
    if (next.tenant_id) this.tenantId = next.tenant_id
    this._cachedJwt = null
    this._cachedModels = null
  }

  async _tryRefresh() {
    if (!this.refreshAuth) return false
    try {
      const refreshed = await this.refreshAuth()
      if (refreshed) {
        this.updateAuth(refreshed)
        return true
      }
    } catch {
      // ignore refresh failures and surface original error
    }
    return false
  }

  /**
   * Fetch and parse the dynamic list of enabled models from the portal home page,
   * caching the parsed list for 1 hour (3,600,000 ms).
   * Falls back to the static list if unauthenticated or if fetching fails.
   * @param {AbortSignal} [signal]
   * @returns {Promise<import('./models.mjs').ModelSpec[]>}
   */
  async fetchAvailableModels(signal) {
    const nowMs = Date.now()
    if (this._cachedModels && nowMs < this._cachedModels.expMs) {
      return this._cachedModels.models
    }

    const { GEMINI_ENTERPRISE_MODELS, parseModelsFromPortalHtml, mergeModels } = await import("./models.mjs")
    const hasSession = Boolean(this.auth?.cookies && Object.keys(this.auth.cookies).length > 0)
    if (!hasSession) {
      return GEMINI_ENTERPRISE_MODELS
    }

    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const cookie = buildCookieHeader(this.auth?.cookies || {})
        const homeUrl = `${AUTH_PORTAL_BASE}/us/home/cid/${encodeURIComponent(this.tenantId)}?csesidx=${encodeURIComponent(this.csesidx)}`
        const resp = await this.fetchImpl(homeUrl, {
          headers: {
            Cookie: cookie,
            "User-Agent": USER_AGENT,
            Referer: `${AUTH_PORTAL_BASE}/`,
            Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          },
          signal: signal ?? AbortSignal.timeout(this.timeoutMs),
        })

        if (resp.status === 401 || resp.status === 403) {
          if (attempt === 1 && (await this._tryRefresh())) continue
        }

        if (!resp.ok) {
          throw new ProtocolError(`Failed to fetch portal HTML: HTTP ${resp.status}`, { status: resp.status })
        }

        const html = await resp.text()
        const dynamic = parseModelsFromPortalHtml(html)
        const merged = mergeModels(dynamic, GEMINI_ENTERPRISE_MODELS)
        this._cachedModels = {
          models: merged,
          expMs: nowMs + 3600000,
        }
        return merged
      } catch (err) {
        if (attempt === 1 && isAuthErrorMessage(err.message) && (await this._tryRefresh())) {
          continue
        }
        // On failure, fall back to static list
        return GEMINI_ENTERPRISE_MODELS
      }
    }
    return GEMINI_ENTERPRISE_MODELS
  }

  /**
   * Fetch XSRF secret from Vertex AI Search portal and sign a 5-min HS256 JWT (cached 270s).
   * @param {AbortSignal} [signal]
   * @returns {Promise<string>}
   */
  async getJwt(signal) {
    const nowMs = Date.now()
    if (this._cachedJwt && nowMs < this._cachedJwt.expMs - 30_000) {
      return this._cachedJwt.token
    }

    for (let attempt = 1; attempt <= 2; attempt++) {
      const cookie = buildCookieHeader(this.auth?.cookies || {})
      const xsrfUrl = `${AUTH_PORTAL_BASE}/auth/getoxsrf?csesidx=${encodeURIComponent(this.csesidx)}`
      const resp = await this.fetchImpl(xsrfUrl, {
        headers: {
          Cookie: cookie,
          "User-Agent": USER_AGENT,
          Referer: `${AUTH_PORTAL_BASE}/`,
          Accept: "*/*",
        },
        signal: signal ?? AbortSignal.timeout(this.timeoutMs),
      })

      if (!resp.ok) {
        const detail = await resp.text().catch(() => "")
        const err = new ProtocolError(
          `Google Discovery Engine auth returned HTTP ${resp.status}: ${detail.slice(0, 400)}`,
          { status: resp.status }
        )
        if (attempt === 1 && isAuthErrorMessage(err.message) && (await this._tryRefresh())) {
          continue
        }
        throw err
      }

      const raw = await resp.text()
      const clean = raw.replace(/^\)\]\}'/, "").trim()
      let data
      try {
        data = JSON.parse(clean)
      } catch {
        throw new ProtocolError("Invalid JSON response from /auth/getoxsrf")
      }

      const xsrfToken = data?.xsrfToken
      const keyId = data?.keyId
      if (!xsrfToken || !keyId) {
        const msg = JSON.stringify(data).slice(0, 300)
        const err = new ProtocolError(
          `Failed to obtain XSRF token or keyId: ${msg}`
        )
        if (attempt === 1 && isAuthErrorMessage(msg) && (await this._tryRefresh())) {
          continue
        }
        throw err
      }

      const jwt = await signHs256Jwt(xsrfToken, keyId, this.csesidx, Math.floor(nowMs / 1000))
      this._cachedJwt = { token: jwt, expMs: nowMs + 270_000 }
      return jwt
    }

    throw new ProtocolError("Failed to obtain Discovery Engine JWT")
  }

  /**
   * Create a new Discovery Engine conversation session.
   * @param {AbortSignal} [signal]
   * @returns {Promise<string>}
   */
  async createConversation(signal) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      const jwt = await this.getJwt(signal)
      const body = {
        configId: this.tenantId,
        additionalParams: { token: "-", origin: "ORIGIN_UNSPECIFIED" },
        createSessionRequest: { session: { name: "-", displayName: "" } },
      }
      const resp = await this.fetchImpl(
        `${DISCOVERY_ENGINE_BASE}/widgetCreateSession`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${jwt}`,
            "X-Goog-Api-Client": API_CLIENT_HEADER,
            Origin: AUTH_PORTAL_BASE,
            Referer: `${AUTH_PORTAL_BASE}/`,
            "User-Agent": USER_AGENT,
          },
          body: JSON.stringify(body),
          signal: signal ?? AbortSignal.timeout(this.timeoutMs),
        }
      )

      if (!resp.ok) {
        const detail = await resp.text().catch(() => "")
        const err = new ProtocolError(
          `widgetCreateSession returned HTTP ${resp.status}: ${detail.slice(0, 400)}`,
          { status: resp.status }
        )
        if (
          attempt === 1 &&
          (resp.status === 401 || resp.status === 403) &&
          (this._cachedJwt = null, await this._tryRefresh())
        ) {
          continue
        }
        throw err
      }

      const data = await resp.json()
      const sessionName = data?.session?.name
      if (!sessionName) {
        throw new ProtocolError("widgetCreateSession did not return a session name")
      }
      return String(sessionName)
    }

    throw new ProtocolError("Failed to create Discovery Engine session")
  }

  /**
   * Stream response text chunks from `widgetStreamAssist`.
   * Yields `{ text, sessionName }`.
   * @param {string} conversationId
   * @param {string} prompt
   * @param {{ signal?: AbortSignal, timeZone?: string, languageCode?: string, serverTools?: boolean }} [opts]
   * @returns {AsyncGenerator<{ text: string, sessionName: string }, void, unknown>}
   */
  async *sendStream(conversationId, prompt, opts = {}) {
    let sessionName = conversationId
    let resp = null

    for (let attempt = 1; attempt <= 2; attempt++) {
      if (!sessionName || !sessionName.startsWith("collections/")) {
        sessionName = await this.createConversation(opts.signal)
      }
      const jwt = await this.getJwt(opts.signal)
      const body = {
        configId: this.tenantId,
        additionalParams: { token: "-", origin: "ORIGIN_UNSPECIFIED" },
        streamAssistRequest: {
          session: sessionName,
          query: { parts: [{ text: prompt }] },
          filter: "",
          fileIds: [],
          answerGenerationMode: "NORMAL",
          agentsSpec: {},
          ...(opts.serverTools === false
            ? {}
            : {
                toolsSpec: {
                  vertexAiSearchSpec: {
                    dataStoreSpecs: this.dataStores.map((ds) => ({ dataStore: ds })),
                  },
                  toolRegistry: "default_tool_registry",
                },
              }),
          languageCode: opts.languageCode || "en-US",
          userMetadata: { timeZone: opts.timeZone || "Asia/Bangkok" },
          assistSkippingMode: "REQUEST_ASSIST",
        },
      }

      const res = await this.fetchImpl(
        `${DISCOVERY_ENGINE_BASE}/widgetStreamAssist`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${jwt}`,
            "X-Goog-Api-Client": API_CLIENT_HEADER,
            Origin: AUTH_PORTAL_BASE,
            Referer: `${AUTH_PORTAL_BASE}/`,
            "User-Agent": USER_AGENT,
          },
          body: JSON.stringify(body),
          signal: opts.signal,
        }
      )

      if (!res.ok) {
        const detail = await res.text().catch(() => "")
        const err = new ProtocolError(
          `widgetStreamAssist returned HTTP ${res.status}: ${detail.slice(0, 400)}`,
          { status: res.status }
        )
        if (attempt === 1 && (res.status === 401 || res.status === 403)) {
          this._cachedJwt = null
          await this._tryRefresh()
          sessionName = ""
          continue
        }
        throw err
      }

      resp = res
      break
    }

    if (!resp || !resp.body) {
      throw new ProtocolError("Empty streaming response body from Discovery Engine")
    }

    for await (const obj of parseJsonStream(resp.body)) {
      const replies = obj?.streamAssistResponse?.answer?.replies
      if (!Array.isArray(replies)) continue
      for (const reply of replies) {
        const text = reply?.groundedContent?.content?.text
        if (text) {
          yield { text: String(text), sessionName }
        }
      }
    }
  }
}
