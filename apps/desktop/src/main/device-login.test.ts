import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  createSignedInApp,
  testOrigin,
} from "../../../server/src/api/testing.ts";
import {
  formatUserCode,
  LoginError,
  probeInstance,
  requestCode,
  verificationUrl,
  waitForApproval,
} from "./device-login.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;

beforeEach(async () => {
  server = await createSignedInApp();
  // The app talks to a real felis server, from one address like a Mac would.
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    headers.set("x-forwarded-for", "203.0.113.9");
    return server.app.request(url, { ...init, headers });
  });
});

afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  await server.cleanup();
});

/** Lets the polling loop run while fake time passes. */
async function elapse(ms: number): Promise<void> {
  for (let passed = 0; passed < ms; passed += 1000) {
    await vi.advanceTimersByTimeAsync(1000);
  }
}

test("a felis instance answers the probe, another site does not", async () => {
  await expect(probeInstance(testOrigin)).resolves.toBeUndefined();
  vi.stubGlobal("fetch", () => Promise.resolve(new Response("<html>")));
  await expect(probeInstance(testOrigin)).rejects.toMatchObject({
    reason: "not-felis",
  });
});

test("the app keeps polling until the owner approves, then holds a working token", async () => {
  vi.useFakeTimers();
  const code = await requestCode(testOrigin);
  expect(formatUserCode(code.user_code)).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  const token = waitForApproval(testOrigin, code, new AbortController().signal);

  // The owner takes a minute: the polls must not trip the rate limit.
  await elapse(60_000);
  await server.browser.get(`/api/auth/device?user_code=${code.user_code}`);
  await server.browser.post("/api/auth/device/approve", {
    userCode: code.user_code,
  });
  await elapse(10_000);

  const me = await server.app.request("/api/me", {
    headers: { authorization: `Bearer ${await token}`, origin: testOrigin },
  });
  expect(me.status).toBe(200);
});

test("a denied code stops the wait", async () => {
  vi.useFakeTimers();
  const code = await requestCode(testOrigin);
  const token = waitForApproval(testOrigin, code, new AbortController().signal);
  const outcome = expect(token).rejects.toMatchObject({ reason: "denied" });
  await server.browser.get(`/api/auth/device?user_code=${code.user_code}`);
  await server.browser.post("/api/auth/device/deny", {
    userCode: code.user_code,
  });
  await elapse(10_000);
  await outcome;
});

test("cancelling stops the wait at once", async () => {
  const code = await requestCode(testOrigin);
  const controller = new AbortController();
  const token = waitForApproval(testOrigin, code, controller.signal);
  controller.abort();
  await expect(token).rejects.toBeInstanceOf(LoginError);
  await expect(token).rejects.toMatchObject({ reason: "cancelled" });
});

test("only the instance's own https or loopback sign-in page is opened", () => {
  expect(
    verificationUrl(
      "https://felis.example/device?x=1",
      "https://felis.example",
    ),
  ).toBe("https://felis.example/device?x=1");
  expect(
    verificationUrl("http://localhost:3000/device", "http://localhost:3000"),
  ).toBe("http://localhost:3000/device");
  const origin = "https://felis.example";
  for (const raw of [
    "file:///etc/passwd",
    "smb://server/share",
    "felis://open/device",
    "ftp://felis.example/device",
    "https://evil.example/device",
    "https://felis.example.evil/device",
    "http://felis.example/device",
    "https://user:pass@felis.example/device",
  ]) {
    expect(verificationUrl(raw, origin)).toBeUndefined();
  }
  expect(
    verificationUrl(
      "http://192.168.1.20:3000/device",
      "http://192.168.1.20:3000",
    ),
  ).toBeUndefined();
});

test("a server answer with a foreign sign-in link is refused", async () => {
  vi.stubGlobal("fetch", () =>
    Promise.resolve(
      new Response(
        JSON.stringify({
          device_code: "device",
          user_code: "K7QDX4MR",
          verification_uri_complete: "file:///etc/passwd",
          expires_in: 60,
          interval: 5,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    ),
  );
  await expect(requestCode(testOrigin)).rejects.toMatchObject({
    reason: "not-felis",
  });
});

test("a silent server does not hold the wait past the code's life", async () => {
  // Accepts the poll and never answers, until it is aborted.
  vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
    return new Promise((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
    });
  });
  const code = {
    device_code: "device",
    user_code: "K7QDX4MR",
    verification_uri_complete: `${testOrigin}/device`,
    expires_in: 0.3,
    interval: 0.05,
  };
  const began = Date.now();
  await expect(
    waitForApproval(testOrigin, code, new AbortController().signal),
  ).rejects.toMatchObject({ reason: "expired" });
  expect(Date.now() - began).toBeLessThan(2_000);

  const cancelled = new AbortController();
  setTimeout(() => cancelled.abort(), 100);
  await expect(
    waitForApproval(testOrigin, { ...code, expires_in: 60 }, cancelled.signal),
  ).rejects.toMatchObject({ reason: "cancelled" });
});
