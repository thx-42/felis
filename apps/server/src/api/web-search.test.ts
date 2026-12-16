// A workspace's keys for the web search services (D-275).
import { webSearchKeysSchema, workspaceSchema } from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { vaultSecret } from "../db/schema.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

const tried: string[] = [];

async function setUp() {
  tried.length = 0;
  server = await createSignedInApp({
    webSearchKeyCheck: async (provider, key) => {
      tried.push(`${provider}:${key}`);
      if (key.startsWith("bad")) throw new Error(`refused ${key}`);
    },
  });
  const created = await server.browser.post("/api/workspaces", {
    name: "Maison",
    icon: "M",
    locale: "fr",
    timezone: "Europe/Paris",
  });
  return `/api/workspaces/${workspaceSchema.parse(await created.json()).id}/web-search/keys`;
}

test("keeps a working key in the vault and lists only its service", async () => {
  const keys = await setUp();
  const added = await server.browser.post(keys, {
    provider: "tavily",
    apiKey: "tvly-good-123",
  });
  expect(added.status).toBe(201);
  expect(tried).toEqual(["tavily:tvly-good-123"]);
  const listed = webSearchKeysSchema.parse(
    await (await server.browser.get(keys)).json(),
  );
  expect(listed.canEdit).toBe(true);
  expect(listed.keys.map((key) => key.provider)).toEqual(["tavily"]);
  expect(JSON.stringify(listed)).not.toContain("tvly-good-123");
  expect(server.db.select().from(vaultSecret).all()).toHaveLength(1);

  const again = await server.browser.post(keys, {
    provider: "tavily",
    apiKey: "tvly-other-1",
  });
  expect(again.status).toBe(409);

  const [key] = listed.keys;
  const removed = await server.browser.get(`${keys}/${key?.id}`, {
    method: "DELETE",
  });
  expect(removed.status).toBe(204);
  expect(server.db.select().from(vaultSecret).all()).toHaveLength(0);
});

test("refuses a key the service refuses, without keeping it or saying it", async () => {
  const keys = await setUp();
  const refused = await server.browser.post(keys, {
    provider: "tinyfish",
    apiKey: "bad-key-12345",
  });
  expect(refused.status).toBe(400);
  const body = await refused.text();
  expect(body).toContain("TinyFish");
  expect(body).not.toContain("bad-key-12345");
  expect(server.db.select().from(vaultSecret).all()).toHaveLength(0);
});

test("returns 409 when two concurrent requests add the same provider", async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let inFlight = 0;
  server = await createSignedInApp({
    webSearchKeyCheck: async () => {
      inFlight += 1;
      if (inFlight === 2) release();
      await gate;
    },
  });
  const created = await server.browser.post("/api/workspaces", {
    name: "Maison",
    icon: "M",
    locale: "fr",
    timezone: "Europe/Paris",
  });
  const keys = `/api/workspaces/${workspaceSchema.parse(await created.json()).id}/web-search/keys`;
  const [first, second] = await Promise.all([
    server.browser.post(keys, { provider: "exa", apiKey: "exa-key-1111" }),
    server.browser.post(keys, { provider: "exa", apiKey: "exa-key-2222" }),
  ]);
  expect([first.status, second.status].sort()).toEqual([201, 409]);
  expect(server.db.select().from(vaultSecret).all()).toHaveLength(1);
});
