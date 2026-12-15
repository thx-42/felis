import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createSignedInApp, testOrigin } from "../api/testing.ts";
import { desktopClientId } from "./auth.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;

let nextAddress = 1;
let clientIp = "";

beforeEach(async () => {
  clientIp = `198.51.102.${nextAddress++}`;
  server = await createSignedInApp();
});

afterEach(async () => {
  vi.useRealTimers();
  await server.cleanup();
});

/** What the Mac app sends: no cookie and no browser, only its own client id. */
function fromTheApp(path: string, body: unknown): Promise<Response> {
  return Promise.resolve(
    server.app.request(path, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": clientIp,
      },
      body: JSON.stringify(body),
    }),
  );
}

async function askForCode(): Promise<{ device: string; user: string }> {
  const response = await fromTheApp("/api/auth/device/code", {
    client_id: desktopClientId,
  });
  expect(response.status).toBe(200);
  const body = (await response.json()) as {
    device_code: string;
    user_code: string;
  };
  return { device: body.device_code, user: body.user_code };
}

function pollWith(device: string): Promise<Response> {
  return fromTheApp("/api/auth/device/token", {
    grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    device_code: device,
    client_id: desktopClientId,
  });
}

test("the app waits, the owner approves in the browser, and the token opens a session", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const code = await askForCode();

  const waiting = await pollWith(code.device);
  expect(waiting.status).toBe(400);
  expect(await waiting.json()).toMatchObject({
    error: "authorization_pending",
  });

  // The page the owner opens claims the code for them, then they approve it.
  const claimed = await server.browser.get(
    `/api/auth/device?user_code=${code.user}`,
  );
  expect(claimed.status).toBe(200);
  const approved = await server.browser.post("/api/auth/device/approve", {
    userCode: code.user,
  });
  expect(approved.status).toBe(200);

  // The app polls every few seconds, never faster than the server allows.
  vi.setSystemTime(Date.now() + 5_000);
  const granted = await pollWith(code.device);
  expect(granted.status).toBe(200);
  const { access_token: token } = (await granted.json()) as {
    access_token: string;
  };

  // The app sends the token as a bearer, without any cookie.
  const me = await server.app.request("/api/me", {
    headers: { authorization: `Bearer ${token}`, origin: testOrigin },
  });
  expect(me.status).toBe(200);
  expect(await me.json()).toMatchObject({
    user: { handle: expect.any(String) },
  });
});

test("a denied code never gives a token", async () => {
  const code = await askForCode();
  await server.browser.get(`/api/auth/device?user_code=${code.user}`);
  const denied = await server.browser.post("/api/auth/device/deny", {
    userCode: code.user,
  });
  expect(denied.status).toBe(200);
  const polled = await pollWith(code.device);
  expect(polled.status).toBe(400);
  expect(await polled.json()).toMatchObject({ error: "access_denied" });
});

test("only the Mac app may ask for a code", async () => {
  const response = await fromTheApp("/api/auth/device/code", {
    client_id: "someone-else",
  });
  expect(response.status).toBe(400);
});

test("without an owner, the approval is refused", async () => {
  const code = await askForCode();
  const stranger = await fromTheApp("/api/auth/device/approve", {
    userCode: code.user,
  });
  expect(stranger.status).toBe(401);
  const polled = await pollWith(code.device);
  expect(polled.status).toBe(400);
  expect(await polled.json()).toMatchObject({ error: "authorization_pending" });
});
