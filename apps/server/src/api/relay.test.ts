import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { phoneLinkOpenedSchema, relayStateSchema } from "@felis/shared";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { Database } from "../db/database.ts";
import { createRelay } from "../relay/relay.ts";
import { createSignedInApp } from "./testing.ts";

const path = "/api/instance/relay";
const defaultUrl = "wss://relay.example.com";
let dataDir: string;
let server: Awaited<ReturnType<typeof createSignedInApp>>;

beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), "felis-relay-api-"));
  // Never started: no test calls a relay on the internet.
  const relay = ({ db }: { db: Database }) =>
    createRelay({
      db,
      dataDir,
      origin: "http://localhost:8787",
      relayUrl: defaultUrl,
      logger: { info: () => {}, warn: () => {} },
    });
  server = await createSignedInApp({ relay });
});

afterEach(async () => {
  await server.cleanup();
  await rm(dataDir, { recursive: true, force: true });
});

async function state() {
  const response = await server.browser.get(path);
  expect(response.status).toBe(200);
  return relayStateSchema.parse(await response.json());
}

function save(body: unknown) {
  return server.browser.get(path, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("the administrator picks a relay of their own, or none", async () => {
  expect(await state()).toMatchObject({ enabled: true, url: null, defaultUrl });
  const saved = await save({ enabled: true, url: " relay.me.example/ " });
  expect(saved.status).toBe(200);
  expect((await state()).url).toBe("wss://relay.me.example");
  expect((await save({ enabled: true, url: "https://x.test" })).status).toBe(
    400,
  );
  await save({ enabled: false, url: null });
  expect((await state()).status).toBe("off");
});

test("only the administrator sees and changes the relay", async () => {
  expect((await server.app.request(path)).status).toBe(401);
  const other = await server.signInSecondAccount();
  expect((await other.get(path)).status).toBe(403);
});

test("a QR code names no relay that would not answer", async () => {
  const response = await server.browser.post("/api/phone-links", {});
  expect(phoneLinkOpenedSchema.parse(await response.json()).relay).toBeNull();
});
