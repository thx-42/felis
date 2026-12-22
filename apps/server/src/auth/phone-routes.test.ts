import { phoneLinkOpenedSchema } from "@felis/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { mobileClientId } from "./auth.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
let nextAddress = 1;
let clientIp = "";

beforeEach(async () => {
  clientIp = `198.51.103.${nextAddress++}`;
  server = await createSignedInApp();
});

afterEach(async () => {
  vi.useRealTimers();
  await server.cleanup();
});

/** What the phone sends: no cookie. */
function fromThePhone(path: string, body: unknown) {
  return server.app.request(path, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": clientIp,
    },
    body: JSON.stringify(body),
  });
}

async function openLink(): Promise<string> {
  const response = await server.browser.post("/api/phone-links", {});
  expect(response.status).toBe(200);
  return phoneLinkOpenedSchema.parse(await response.json()).code;
}

async function askForCode() {
  const response = await fromThePhone("/api/auth/device/code", {
    client_id: mobileClientId,
  });
  expect(response.status).toBe(200);
  return (await response.json()) as { device_code: string; user_code: string };
}

/** The whole path: QR code, claim, approval on the computer, token. */
async function linkedToken(): Promise<string> {
  vi.useFakeTimers({ toFake: ["Date"] });
  const code = await openLink();
  const asked = await askForCode();
  const claim = { code, userCode: asked.user_code, device: "iPhone" };
  expect((await fromThePhone("/api/phone-links/claim", claim)).status).toBe(
    200,
  );
  const seen = await server.browser.get(`/api/phone-links/${code}`);
  expect(await seen.json()).toEqual({
    claim: { userCode: asked.user_code, device: "iPhone" },
  });
  await server.browser.get(`/api/auth/device?user_code=${asked.user_code}`);
  await server.browser.post("/api/auth/device/approve", {
    userCode: asked.user_code,
  });
  vi.setSystemTime(Date.now() + 5_000);
  const granted = await fromThePhone("/api/auth/device/token", {
    grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    device_code: asked.device_code,
    client_id: mobileClientId,
  });
  expect(granted.status).toBe(200);
  return ((await granted.json()) as { access_token: string }).access_token;
}

function openSession(headers: Record<string, string>, to = "/w/1/t/2") {
  return server.app.request(`/api/phone-session?to=${encodeURIComponent(to)}`, {
    headers,
  });
}

test("a phone answers the QR code, and its token opens the web view's session", async () => {
  const token = await linkedToken();
  const opened = await openSession({ authorization: `Bearer ${token}` });
  expect(opened.status).toBe(302);
  expect(opened.headers.get("location")).toBe("/w/1/t/2");
  const cookie = opened.headers.get("set-cookie") ?? "";
  expect(cookie).toMatch(/HttpOnly/i);
  expect(cookie).toMatch(/Secure/i);
  const me = await server.app.request("/api/me", {
    headers: { cookie: cookie.split(";")[0] ?? "" },
  });
  expect(me.status).toBe(200);
});

test("the session never leads to another site", async () => {
  const token = await linkedToken();
  for (const to of [
    "https://evil.test/",
    "//evil.test",
    "/\\evil.test",
    "/..//evil.test",
  ]) {
    const opened = await openSession({ authorization: `Bearer ${token}` }, to);
    const place = opened.headers.get("location") ?? "";
    expect(new URL(place, "https://felis.example.test").origin).toBe(
      "https://felis.example.test",
    );
  }
});

test("without a valid bearer there is no session, whatever the cookies", async () => {
  expect((await openSession({})).status).toBe(401);
  const wrong = { authorization: "Bearer nope" };
  expect((await openSession(wrong)).status).toBe(401);
  expect((await server.browser.get("/api/phone-session")).status).toBe(401);
});

test("a QR code serves one phone, and expires", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const code = await openLink();
  const claim = { code, userCode: "ABCD2345", device: "Pixel" };
  expect((await fromThePhone("/api/phone-links/claim", claim)).status).toBe(
    200,
  );
  const other = { ...claim, device: "Other" };
  expect((await fromThePhone("/api/phone-links/claim", other)).status).toBe(
    404,
  );
  const late = await openLink();
  vi.setSystemTime(Date.now() + 5 * 60_000);
  const expired = await fromThePhone("/api/phone-links/claim", {
    ...claim,
    code: late,
  });
  expect(expired.status).toBe(404);
});

test("only a signed-in owner shows a QR code or reads its answer", async () => {
  const code = await openLink();
  expect((await fromThePhone("/api/phone-links", {})).status).toBe(401);
  const read = await server.app.request(`/api/phone-links/${code}`);
  expect(read.status).toBe(401);
});
