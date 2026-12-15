import { randomBytes } from "node:crypto";
import { registrationContextSchema } from "@felis/shared";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createApp } from "../app.ts";
import { handle, passkey, setupToken, user } from "../db/schema.ts";
import { createTestDatabase } from "../db/testing.ts";
import { createAuth } from "./auth.ts";
import { createSetup } from "./setup.ts";
import { issueToken } from "./setup-token.ts";
import { signInWithPassword, testPassword } from "./testing/account.ts";
import {
  addPasskey,
  type Browser,
  createBrowser,
} from "./testing/passkey-client.ts";
import { createSoftwareAuthenticator } from "./testing/software-authenticator.ts";

const origin = "https://felis.example.test";
const account = { handle: "teo", displayName: "Teo" };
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
  app = createApp({
    auth,
    setup,
    trustProxy: { kind: "x-forwarded-for", hops: 1 },
  });
});

let nextAddress = 1;
const client = () =>
  createBrowser(app, origin, {
    "x-forwarded-for": `198.51.103.${nextAddress++}`,
  });

afterEach(async () => {
  await testDb.cleanup();
});

async function contextFrom(response: Response): Promise<string> {
  expect(response.status).toBe(200);
  return registrationContextSchema.parse(await response.json()).context;
}

async function install(browser: Browser) {
  const token = issueToken(testDb.db, "setup");
  const context = await contextFrom(
    await browser.post("/api/setup", { token, ...account }),
  );
  const response = await browser.post("/api/setup/password", {
    context,
    password: testPassword,
  });
  expect(response.status).toBe(200);
  return { token, context };
}

test("installs the first account once, then closes registration", async () => {
  const browser = client();
  expect(await (await browser.get("/api/setup")).json()).toEqual({
    installed: false,
  });
  const { token, context } = await install(browser);

  expect(await (await browser.get("/api/setup")).json()).toEqual({
    installed: true,
  });
  expect(testDb.db.select().from(user).all()).toMatchObject([
    { handle: "teo", name: "Teo" },
  ]);
  const again = await browser.post("/api/setup", {
    token,
    handle: "intrus",
    displayName: "Intrus",
  });
  expect(again.status).toBe(403);
  const stranger = client();
  const reused = await stranger.post("/api/setup/password", {
    context,
    password: "an intruder password",
  });
  expect(reused.status).toBe(403);
});

test.each(["unknown", "expired", "recovery"])(
  "refuses an installation with an %s token",
  async (kind) => {
    let token = "not-a-token";
    if (kind === "recovery") token = issueToken(testDb.db, "recovery");
    if (kind === "expired") {
      token = issueToken(testDb.db, "setup");
      testDb.db
        .update(setupToken)
        .set({ expiresAt: new Date(Date.now() - 1000) })
        .run();
    }
    const response = await client().post("/api/setup", {
      token,
      ...account,
    });
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: "INVALID_TOKEN" });
  },
);

test("rejects an invalid handle", async () => {
  const response = await client().post("/api/setup", {
    token: issueToken(testDb.db, "setup"),
    handle: "Teo !",
    displayName: "Teo",
  });
  expect(response.status).toBe(400);
});

test("rejects a password that is too short", async () => {
  const browser = client();
  const context = await contextFrom(
    await browser.post("/api/setup", {
      token: issueToken(testDb.db, "setup"),
      ...account,
    }),
  );
  const response = await browser.post("/api/setup/password", {
    context,
    password: "short",
  });
  expect(response.status).toBe(400);
  expect(testDb.db.select().from(user).all()).toHaveLength(0);
  expect(testDb.db.select().from(handle).all()).toHaveLength(0);
});

test("recovers the account with a single-use link and drops its passkeys", async () => {
  const owner = client();
  await install(owner);
  const authenticator = createSoftwareAuthenticator(origin);
  expect((await addPasskey(owner, authenticator)).status).toBe(200);

  const token = issueToken(testDb.db, "recovery");
  const first = client();
  const second = client();
  const context = await contextFrom(
    await first.post("/api/recovery", { token }),
  );
  const rival = await contextFrom(
    await second.post("/api/recovery", { token }),
  );

  const replacement = "a replacement password";
  const done = await first.post("/api/setup/password", {
    context,
    password: replacement,
  });
  expect(done.status).toBe(200);
  const late = await second.post("/api/setup/password", {
    context: rival,
    password: "a rival password",
  });
  expect(late.status).toBe(403);

  expect(testDb.db.select().from(user).all()).toHaveLength(1);
  expect(testDb.db.select().from(passkey).all()).toHaveLength(0);
  const later = client();
  expect((await signInWithPassword(later, "teo", replacement)).status).toBe(
    200,
  );
  expect((await later.post("/api/recovery", { token })).status).toBe(403);
});
