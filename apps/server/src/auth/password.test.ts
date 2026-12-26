import { randomBytes } from "node:crypto";
import { base32 } from "@better-auth/utils/base32";
import { createOTP } from "@better-auth/utils/otp";
import { registrationContextSchema } from "@felis/shared";
import { afterEach, beforeEach, expect, test } from "vitest";
import { z } from "zod";
import { createApp } from "../app.ts";
import { createTestDatabase } from "../db/testing.ts";
import { createAuth } from "./auth.ts";
import { createSetup } from "./setup.ts";
import { issueToken } from "./setup-token.ts";
import { type Browser, createBrowser } from "./testing/passkey-client.ts";

const origin = "https://felis.example.test";
const password = "correct horse battery";
let testDb: Awaited<ReturnType<typeof createTestDatabase>>;
let app: ReturnType<typeof createApp>;

beforeEach(async () => {
  testDb = await createTestDatabase();
  const setup = createSetup(testDb.db);
  const auth = createAuth({
    db: testDb.db,
    origin,
    secret: randomBytes(32).toString("base64"),
  });
  const trustProxy = { kind: "x-forwarded-for", hops: 1 } as const;
  app = createApp({ auth, setup, trustProxy });
});

afterEach(async () => {
  await testDb.cleanup();
});

let nextAddress = 1;
const browser = () =>
  createBrowser(app, origin, {
    "x-forwarded-for": `198.51.101.${nextAddress++}`,
  });

async function contextFor(b: Browser, path: string, body: object) {
  const response = await b.post(path, body);
  expect(response.status).toBe(200);
  return registrationContextSchema.parse(await response.json()).context;
}

async function signedInHandle(b: Browser): Promise<string | undefined> {
  const body = z
    .object({ user: z.object({ handle: z.string() }) })
    .nullable()
    .parse(await (await b.get("/api/auth/get-session")).json());
  return body?.user.handle;
}

async function installWithPassword(): Promise<Browser> {
  const b = browser();
  const token = issueToken(testDb.db, "setup");
  const context = await contextFor(b, "/api/setup", {
    token,
    handle: "teo",
    displayName: "Teo",
  });
  const response = await b.post("/api/setup/password", { context, password });
  expect(response.status).toBe(200);
  return b;
}

async function enableTotp(b: Browser): Promise<() => Promise<string>> {
  const enabled = await b.post("/api/auth/two-factor/enable", { password });
  const { totpURI } = z
    .object({ totpURI: z.string() })
    .parse(await enabled.json());
  const secret = new URL(totpURI).searchParams.get("secret") ?? "";
  const otp = createOTP(base32.decode(secret));
  const verified = await b.post("/api/auth/two-factor/verify-totp", {
    code: await otp.totp(),
  });
  expect(verified.status).toBe(200);
  return otp.totp;
}

test("installs with a password, then signs in by handle", async () => {
  const owner = await installWithPassword();
  expect(await signedInHandle(owner)).toBe("teo");
  expect(await (await owner.get("/api/setup")).json()).toEqual({
    installed: true,
  });

  const other = browser();
  const wrong = await other.post("/api/sign-in/password", {
    handle: "teo",
    password: "not the password",
  });
  expect(wrong.status).toBe(401);
  const unknown = await other.post("/api/sign-in/password", {
    handle: "personne",
    password,
  });
  expect(unknown.status).toBe(401);
  await other.post("/api/sign-in/password", { handle: "Teo", password });
  expect(await signedInHandle(other)).toBe("teo");
});

test("asks for the TOTP code after the password", async () => {
  const code = await enableTotp(await installWithPassword());

  const other = browser();
  const first = await other.post("/api/sign-in/password", {
    handle: "teo",
    password,
  });
  expect(await first.json()).toMatchObject({ twoFactorRedirect: true });
  // No session yet: the desktop app follows this header (D-423).
  expect(first.headers.get("set-auth-token")).toBeNull();
  expect(await signedInHandle(other)).toBeUndefined();
  const badCode = await other.post("/api/auth/two-factor/verify-totp", {
    code: "000000",
  });
  expect(badCode.status).toBe(401);
  await other.post("/api/auth/two-factor/verify-totp", { code: await code() });
  expect(await signedInHandle(other)).toBe("teo");
});

test("recovery sets a new password and turns the second factor off", async () => {
  const owner = await installWithPassword();
  await enableTotp(owner);

  const rescuer = browser();
  const context = await contextFor(rescuer, "/api/recovery", {
    token: issueToken(testDb.db, "recovery"),
  });
  const newPassword = "a brand new password";
  await rescuer.post("/api/setup/password", { context, password: newPassword });
  expect(await signedInHandle(rescuer)).toBe("teo");
  expect(await signedInHandle(owner)).toBeUndefined();

  const later = browser();
  await later.post("/api/sign-in/password", {
    handle: "teo",
    password: newPassword,
  });
  expect(await signedInHandle(later)).toBe("teo");
  const reused = await rescuer.post("/api/setup/password", {
    context,
    password,
  });
  expect(reused.status).toBe(403);
});

test("a session nobody asked to remember ends with the browser", async () => {
  await installWithPassword();
  // Each from its own address: sign-ins are rate limited.
  const sessionCookie = async (rememberMe: boolean | undefined) => {
    const from = {
      "x-forwarded-for": `203.0.113.${String(rememberMe).length}`,
    };
    const other = createBrowser(app, origin, from);
    const response = await other.post("/api/sign-in/password", {
      handle: "teo",
      password,
      ...(rememberMe === undefined ? {} : { rememberMe }),
    });
    const cookie = response.headers
      .getSetCookie()
      .find((line) => line.includes("session_token="));
    return cookie ?? "";
  };
  expect(await sessionCookie(undefined)).toMatch(/Max-Age=\d+/i);
  expect(await sessionCookie(true)).toMatch(/Max-Age=\d+/i);
  const short = await sessionCookie(false);
  expect(short).toContain("session_token=");
  expect(short).not.toMatch(/Max-Age|Expires/i);
});
