/**
 * Magpie / OpenCode Provider Plugin for Google Gemini Enterprise (TH-AI Passport).
 *
 * Pure JS/ESM running natively in Magpie's Bun host — no Python daemon required.
 */

import {
  authStateFromMagpie,
  serializeAuthState,
  syncFromCDP,
  validateAuthState,
} from "./src/auth.mjs"
import { createCdpAuthorization } from "./src/auth-flow.mjs"
import { DiscoveryEngineClient } from "./src/discovery-engine.mjs"
import {
  buildMagpieModels,
  buildOpenAIModelsPayload,
  NPM_ADAPTER,
  PROVIDER_ID,
  PROVIDER_NAME,
} from "./src/models.mjs"
import { handleChatCompletions } from "./src/openai.mjs"
import { SessionStore } from "./src/sessions.mjs"

const VIRTUAL_BASE_URL = "https://gemini-enterprise.local/v1"

/**
 * @param {any} ctx
 */
export async function GeminiEnterprisePlugin(ctx) {
  /** @type {Map<string, DiscoveryEngineClient>} */
  const clientsByKey = new Map()
  const stores = new WeakMap()
  const sessionsFor = (client) => {
    let entry = stores.get(client)
    if (!entry || entry.generation !== client._generation) {
      entry = { generation: client._generation, sessions: new SessionStore({ maxSessions: 128, ttlMs: 60 * 60 * 1000 }) }
      stores.set(client, entry)
    }
    return entry.sessions
  }

  /**
   * @param {() => Promise<any> | any} getAuth
   */
  const getClient = async (getAuth) => {
    const rawAuth = typeof getAuth === "function" ? await getAuth() : getAuth
    const authState = authStateFromMagpie(rawAuth)
    const cacheKey = `${authState.tenant_id || ""}:${authState.csesidx || ""}`

    let client = clientsByKey.get(cacheKey)
    if (!client) {
      client = new DiscoveryEngineClient({
        auth: authState,
        refreshAuth: async () => {
          const refreshed = await syncFromCDP({ fallbackKeychain: false })
          if (refreshed && ctx?.client?.auth?.set) {
            try {
              await ctx.client.auth.set({
                path: { id: PROVIDER_ID },
                body: {
                  type: "api",
                  key: serializeAuthState(refreshed),
                },
              })
            } catch {
              // ignore host persistence errors; still return refreshed auth in-memory
            }
          }
          return refreshed
        },
      })
      clientsByKey.set(cacheKey, client)
    } else if (Object.keys(authState.cookies || {}).length > 0) {
      client.updateAuth(authState)
    }
    return client
  }

  return {
    auth: {
      provider: PROVIDER_ID,
      methods: [
        {
          type: "oauth",
          label: "Sign in with browser (auto-detected, no paste)",
          authorize: () => createCdpAuthorization(),
        },
        {
          type: "api",
          label: "Paste Cookie header, cURL command, or credential JSON",
        },
      ],
      loader: async (getAuth) => {
        return {
          baseURL: VIRTUAL_BASE_URL,
          apiKey: "gemini-enterprise-managed",
          fetch: async (input, init) => {
            const request =
              input instanceof Request ? input : new Request(String(input), init)
            const url = new URL(request.url)

            if (url.pathname.endsWith("/models") && request.method === "GET") {
              const client = await getClient(getAuth)
              if (validateAuthState(client.auth).ok) client.prewarmInBackground?.()
              const catalog = await client.fetchAvailableModels()
              return Response.json(buildOpenAIModelsPayload(catalog))
            }

            if (
              url.pathname.endsWith("/chat/completions") &&
              request.method === "POST"
            ) {
              const client = await getClient(getAuth)
              const validation = validateAuthState(client.auth)
              if (!validation.ok) {
                const refreshed = await syncFromCDP({ fallbackKeychain: false })
                if (refreshed && validateAuthState(refreshed).ok) {
                  client.updateAuth(refreshed)
                } else {
                  return Response.json(
                    {
                      error: {
                        message:
                          "Gemini Enterprise credentials missing or expired. " +
                          `Missing cookies: ${validation.missing.join(", ")}. ` +
                          "Run `magpie plugin login gemini-enterprise`.",
                        type: "authentication_error",
                      },
                    },
                    { status: 401 }
                  )
                }
              }
              return handleChatCompletions(request, { client, sessions: sessionsFor(client) })
            }

            return Response.json(
              {
                error: {
                  message: `Unsupported gemini-enterprise endpoint: ${request.method} ${url.pathname}`,
                  type: "invalid_request_error",
                },
              },
              { status: 404 }
            )
          },
        }
      },
    },
    config: async (cfg) => {
      cfg.provider ??= {}
      const existing = cfg.provider[PROVIDER_ID] ?? {}
      const activeClient = clientsByKey.values().next().value
      const catalog = activeClient?.cachedModels?.()
      cfg.provider[PROVIDER_ID] = {
        npm: NPM_ADAPTER,
        ...existing,
        name: existing.name || PROVIDER_NAME,
        api: VIRTUAL_BASE_URL,
        models: {
          ...buildMagpieModels(catalog),
          ...(existing.models ?? {}),
        },
      }
    },
    provider: {
      id: PROVIDER_ID,
      npm: NPM_ADAPTER,
      models: async (_given, ctx) => {
        try {
          const client = ctx?.auth
            ? await getClient(() => ctx.auth)
            : clientsByKey.values().next().value
          if (client) {
            if (validateAuthState(client.auth).ok) client.prewarmInBackground?.()
            const catalog = await client.fetchAvailableModels()
            return buildMagpieModels(catalog)
          }
        } catch {
          // fall back to static catalog on error
        }
        return buildMagpieModels()
      },
    },
  }
}

export default {
  id: PROVIDER_ID,
  server: GeminiEnterprisePlugin,
}
