import { randomBytes } from "node:crypto";
import { healthSchema } from "@felis/shared";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createApp } from "./app.ts";
import { createAuth } from "./auth/auth.ts";
import { createSetup } from "./auth/setup.ts";
import { createTestDatabase } from "./db/testing.ts";

let testDb: Awaited<ReturnType<typeof createTestDatabase>>;
let app: ReturnType<typeof createApp>;

beforeEach(async () => {
  testDb = await createTestDatabase();
  const setup = createSetup(testDb.db);
  const auth = createAuth({
    db: testDb.db,
    origin: "http://localhost:8787",
    secret: randomBytes(32).toString("base64"),
  });
  app = createApp({ auth, setup });
});

afterEach(async () => {
  await testDb.cleanup();
});

test("returns the shared health contract", async () => {
  const response = await app.request("/api/health");
  expect(response.status).toBe(200);
  expect(healthSchema.parse(await response.json())).toEqual({
    status: "ok",
    name: "felis",
  });
});

test("returns 404 for an unknown route", async () => {
  const response = await app.request("/api/unknown");
  expect(response.status).toBe(404);
});

test("translates an unknown route and page in the visitor's language", async () => {
  const api = await app.request("/api/unknown");
  expect(await api.json()).toEqual({
    code: "NOT_FOUND",
    message: "Route inconnue.",
  });
  const page = await app.request("/unknown", {
    headers: { "accept-language": "en" },
  });
  expect(await page.text()).toBe("Page not found.");
});
