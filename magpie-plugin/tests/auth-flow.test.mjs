import { describe, expect, test } from "bun:test"
import { createCdpAuthorization } from "../src/auth-flow.mjs"

describe("CDP authorization", () => {
  test("does not report an expired Discovery Engine cookie as signed in", async () => {
    const auth = {
      cookies: { "__Secure-C_SES": "expired" },
      csesidx: "123",
      tenant_id: "tenant",
    }
    const result = await createCdpAuthorization({
      sync: async () => auth,
      verify: async () => ({
        ok: false,
        error: "Google Discovery Engine session expired (EXPIRED_SIGN_IN).",
      }),
      launch: async () => {},
      pollMs: 1,
      timeoutMs: 10,
    })

    expect(result.url).toBe("")
    expect(result.instructions).toContain("expired")
    const out = await result.callback()
    expect(out.type).toBe("failed")
    expect(out.error).toContain("EXPIRED_SIGN_IN")
  })
})

describe("browser login flow", () => {
  const good = { cookies: { "__Secure-C_SES": "ok" }, csesidx: "1", tenant_id: "t" }

  test("launches browser and succeeds once the user's session verifies", async () => {
    let launched = 0
    let polls = 0
    const result = await createCdpAuthorization({
      sync: async () => {
        polls++
        return polls < 3 ? null : good
      },
      verify: async () => ({ ok: true }),
      launch: async () => { launched++ },
      pollMs: 1,
      timeoutMs: 1000,
    })
    const out = await result.callback()
    expect(launched).toBe(1)
    expect(out.type).toBe("success")
    expect(JSON.parse(out.key).cookies["__Secure-C_SES"]).toBe("ok")
  })

  test("never accepts a stale session: times out as failed", async () => {
    const result = await createCdpAuthorization({
      sync: async () => good,
      verify: async () => ({ ok: false, error: "EXPIRED_SIGN_IN" }),
      launch: async () => {},
      pollMs: 1,
      timeoutMs: 20,
    })
    const out = await result.callback()
    expect(out.type).toBe("failed")
    expect(out.error).toContain("EXPIRED_SIGN_IN")
  })
})
