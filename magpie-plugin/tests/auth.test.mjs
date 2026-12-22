import { describe, expect, test } from "bun:test"
import {
  buildCookieHeader,
  extractParamsFromUrl,
  parseCookieHeader,
  parseCredentialInput,
  validateAuthState,
} from "../src/auth.mjs"

describe("auth helpers", () => {
  test("parses JSON credential object", () => {
    const raw = JSON.stringify({
      cookies: { "__Secure-C_SES": "abc", SID: "xyz" },
      csesidx: "12345",
      tenant_id: "tenant-1",
    })
    const state = parseCredentialInput(raw)
    expect(state.cookies["__Secure-C_SES"]).toBe("abc")
    expect(state.csesidx).toBe("12345")
    expect(state.tenant_id).toBe("tenant-1")
    expect(validateAuthState(state).ok).toBe(true)
  })

  test("parses cURL command with -H Cookie and URL params", () => {
    const curl =
      "curl 'https://vertexaisearch.cloud.google/auth/getoxsrf?csesidx=999&cid=11111111-2222-3333-4444-555555555555' " +
      "-H 'Cookie: __Host-C_OSES=tok1; SAPISID=tok2'"
    const state = parseCredentialInput(curl)
    expect(state.csesidx).toBe("999")
    expect(state.tenant_id).toBe("11111111-2222-3333-4444-555555555555")
    expect(state.cookies["__Host-C_OSES"]).toBe("tok1")
    expect(state.cookies.SAPISID).toBe("tok2")
    expect(validateAuthState(state).ok).toBe(true)
  })

  test("parses raw Cookie header and builds header back", () => {
    const parsed = parseCookieHeader("Cookie: SID=111; OSES=222")
    expect(parsed).toEqual({ SID: "111", OSES: "222" })
    expect(buildCookieHeader(parsed)).toBe("SID=111; OSES=222")
  })

  test("extracts URL params safely", () => {
    expect(
      extractParamsFromUrl("https://vertexaisearch.cloud.google/?csesidx=777")
    ).toEqual({ csesidx: "777" })
    expect(
      extractParamsFromUrl(
        "https://vertexaisearch.cloud.google/home/cid/70e36ff1-c0e0-4da7-841e-017ad9c3c4eb?csesidx=735410566"
      )
    ).toEqual({
      csesidx: "735410566",
      tenant_id: "70e36ff1-c0e0-4da7-841e-017ad9c3c4eb",
    })
  })

  test("extracts URL params and Cookie header from multi-line paste", () => {
    const pasted = [
      "https://vertexaisearch.cloud.google/us/home/cid/70e36ff1-c0e0-4da7-841e-017ad9c3c4eb?csesidx=99714351",
      "Cookie: __Host-C_OSES=abc; __Secure-C_SES=def",
    ].join("\n")
    const state = parseCredentialInput(pasted)
    expect(state.csesidx).toBe("99714351")
    expect(state.tenant_id).toBe("70e36ff1-c0e0-4da7-841e-017ad9c3c4eb")
    expect(state.cookies["__Host-C_OSES"]).toBe("abc")
    expect(state.cookies["__Secure-C_SES"]).toBe("def")
    expect(validateAuthState(state).ok).toBe(true)
  })

  test("rejects missing session cookies", () => {
    const v = validateAuthState({ cookies: { foo: "bar" } })
    expect(v.ok).toBe(false)
    expect(v.missing.length).toBeGreaterThan(0)
  })
})
