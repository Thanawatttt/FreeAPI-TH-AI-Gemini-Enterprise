import { describe, expect, test } from "bun:test"
import { buildLaunchCommand, createCdpAuthorization, detectChromiumBrowser } from "../src/auth-flow.mjs"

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


describe("cross-platform browser detection", () => {
  test("uses browser path and app overrides", () => {
    expect(detectChromiumBrowser({ platform: "linux", env: { AIPASS_BROWSER_PATH: "/custom/chrome" }, exists: () => false, which: () => null }))
      .toEqual({ kind: "executable", path: "/custom/chrome", name: "chrome" })
    expect(detectChromiumBrowser({ platform: "win32", env: { AIPASS_BROWSER_PATH: "C:/Program Files/Chrome/chrome.exe" }, exists: () => false, which: () => null }))
      .toEqual({ kind: "executable", path: "C:/Program Files/Chrome/chrome.exe", name: "chrome" })
    expect(detectChromiumBrowser({ platform: "win32", env: { AIPASS_BROWSER_APP: "chrome.exe" }, exists: () => false, which: (name) => name === "chrome.exe" ? "C:\\Program Files\\Chrome\\chrome.exe" : null }))
      .toEqual({ kind: "executable", path: "C:\\Program Files\\Chrome\\chrome.exe", name: "chrome" })
    expect(detectChromiumBrowser({ platform: "darwin", env: { AIPASS_BROWSER_APP: "Arc" }, exists: () => false, which: () => null }))
      .toEqual({ kind: "macos-app", path: "Arc", name: "Arc" })
  })

  test("detects installed browsers on macOS, Linux, and Windows", () => {
    const mac = detectChromiumBrowser({ platform: "darwin", env: { HOME: "/Users/u" }, exists: (path) => path === "/Applications/Google Chrome.app", which: () => null })
    expect(mac).toEqual({ kind: "macos-app", path: "/Applications/Google Chrome.app", name: "Google Chrome" })
    const linux = detectChromiumBrowser({ platform: "linux", env: {}, exists: () => false, which: (name) => name === "brave-browser" ? "/usr/bin/brave-browser" : null })
    expect(linux).toEqual({ kind: "executable", path: "/usr/bin/brave-browser", name: "Brave" })
    const win = detectChromiumBrowser({ platform: "win32", env: { PROGRAMFILES: "C:\\Program Files" }, exists: (path) => path.endsWith("msedge.exe"), which: () => null })
    expect(win.name).toBe("Microsoft Edge")
    expect(win.path).toContain("msedge.exe")
  })

  test("builds OS fallback and dedicated-profile CDP launch commands", () => {
    for (const [platform, command] of [["darwin", "open"], ["linux", "xdg-open"], ["win32", "cmd"]]) {
      const fallback = buildLaunchCommand(null, { url: "https://example.test/login", port: 9222, profile: "/profile", platform })
      expect(fallback.mode).toBe("fallback")
      expect(fallback.command).toBe(command)
      expect(fallback.args).toContain("https://example.test/login")
    }
    expect(buildLaunchCommand({ kind: "executable", path: "/usr/bin/chrome", name: "Chrome" }, {
      url: "https://example.test/login", port: 9222, profile: "/profile", platform: "linux",
    })).toEqual({ mode: "cdp", command: "/usr/bin/chrome", args: ["--remote-debugging-port=9222", "--user-data-dir=/profile", "https://example.test/login"] })
  })

  test("fallback login explains how to paste credentials", async () => {
    const result = await createCdpAuthorization({
      sync: async () => null,
      verify: async () => ({ ok: false }),
      launch: async () => ({ mode: "fallback" }),
      pollMs: 1,
      timeoutMs: 5,
    })
    const outcome = await result.callback()
    expect(outcome.type).toBe("failed")
    expect(outcome.error).toContain("magpie plugin login gemini-enterprise api")
  })
})

test("reports missing index, keeps waiting and never logs private details", async () => {
  const logs = []
  let count = 0
  const flow = await createCdpAuthorization({
    sync: async () => ({ cookies: { SID: "synthetic" } }),
    verify: async () => ++count < 4 ? { ok: false, error: "Missing session index private-data" } : { ok: true },
    launch: async () => ({}),
    report: message => logs.push(message),
    pollMs: 1,
  })
  expect((await flow.callback()).type).toBe("success")
  expect(logs).toHaveLength(1)
  expect(logs[0]).toContain("Missing session index")
  expect(logs[0]).not.toContain("private-data")
})

test("stops early on browser connection failure", async () => {
  const flow = await createCdpAuthorization({
    sync: async () => null, launch: async () => ({}),
    browserReady: async () => false, disconnectMs: 0,
  })
  const out = await flow.callback()
  expect(out.type).toBe("failed")
  expect(out.error).toContain("BROWSER_UNREACHABLE")
})

test("a responding browser without a session is not a connection failure", async () => {
  const flow = await createCdpAuthorization({
    sync: async () => null, launch: async () => ({}),
    browserReady: async () => true, timeoutMs: 0,
  })
  const out = await flow.callback()
  expect(out.type).toBe("failed")
  expect(out.error).toContain("Browser responding")
})
