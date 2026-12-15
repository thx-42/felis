import { meSchema, workspaceSchema } from "@felis/shared";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createBrowser } from "../auth/testing/passkey-client.ts";
import { workspace } from "../db/schema.ts";
import { createSignedInApp, testOrigin } from "./testing.ts";

const input = {
  name: "Maison",
  icon: "M",
  locale: "fr",
  timezone: "Europe/Paris",
};
let server: Awaited<ReturnType<typeof createSignedInApp>>;

beforeEach(async () => {
  server = await createSignedInApp();
});

afterEach(async () => {
  await server.cleanup();
});

test("creates a workspace with default room, keeps its colour, and lists it for its owner", async () => {
  const created = await server.browser.post("/api/workspaces", input);
  expect(created.status).toBe(201);
  const { id } = workspaceSchema.parse(await created.json());

  const sidebar = await server.browser.get(`/api/workspaces/${id}/sidebar`);
  expect(await sidebar.json()).toMatchObject({ rooms: [{ name: "général" }] });

  const colored = await server.browser.post("/api/workspaces", {
    ...input,
    name: "Bureau",
    color: "#34d399",
  });
  expect(colored.status).toBe(201);
  const { id: secondId } = workspaceSchema.parse(await colored.json());

  const me = meSchema.parse(await (await server.browser.get("/api/me")).json());
  expect(me.user).toMatchObject({ handle: "teo", displayName: "Teo" });
  expect(me.workspaces).toEqual([
    { id, ...input, color: "#7b93ff", cat: null, avatarUrl: null },
    {
      id: secondId,
      ...input,
      name: "Bureau",
      color: "#34d399",
      cat: null,
      avatarUrl: null,
    },
  ]);
});

test("validates colour, time zone, and single-grapheme icon on creation", async () => {
  const zalgo = `a${"\u0301".repeat(40)}`;
  for (const invalid of [
    { color: "#000000" },
    { timezone: "Mars/Olympus" },
    { icon: "AB" },
    { icon: "🏠🏠" },
    { icon: zalgo },
  ]) {
    const response = await server.browser.post("/api/workspaces", {
      ...input,
      ...invalid,
    });
    expect(response.status, JSON.stringify(invalid)).toBe(400);
  }
  expect(server.db.select().from(workspace).all()).toHaveLength(0);

  const flag = await server.browser.post("/api/workspaces", {
    ...input,
    icon: "🇫🇷",
  });
  expect(flag.status).toBe(201);
  expect(server.db.select().from(workspace).all()).toHaveLength(1);
});

test("refuses anonymous requests", async () => {
  const anonymous = createBrowser(server.app, testOrigin);
  expect((await anonymous.get("/api/me")).status).toBe(401);
  const response = await anonymous.post("/api/workspaces", input);
  expect(response.status).toBe(401);
});

test("stores a workspace photo, serves it back, and replaces it with a look", async () => {
  const created = await server.browser.post("/api/workspaces", input);
  const { id } = workspaceSchema.parse(await created.json());
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64",
  );
  const sent = await server.browser.get(`/api/workspaces/${id}/avatar`, {
    method: "PUT",
    headers: { "content-type": "image/png" },
    body: png,
  });
  expect(sent.status).toBe(200);

  const me = meSchema.parse(await (await server.browser.get("/api/me")).json());
  const url = me.workspaces[0]?.avatarUrl ?? "";
  expect(url).not.toBe("");
  const served = await server.browser.get(url);
  expect(Buffer.from(await served.arrayBuffer())).toEqual(png);

  const response = await server.browser.get(`/api/workspaces/${id}/look`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ icon: "🏠", color: "#34d399", cat: null }),
  });
  expect(meSchema.parse(await response.json()).workspaces).toMatchObject([
    { icon: "🏠", color: "#34d399", cat: null, avatarUrl: null },
  ]);
});

test("keeps the order a human gives their workspaces, new ones last", async () => {
  const create = async (name: string) =>
    workspaceSchema.parse(
      await (
        await server.browser.post("/api/workspaces", { ...input, name })
      ).json(),
    ).id;
  const [a, b, c] = [await create("A"), await create("B"), await create("C")];
  const saved = await server.browser.get("/api/me/workspace-order", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ workspaceIds: [c, a, "not-mine", b] }),
  });
  expect(saved.status).toBe(200);
  const d = await create("D");

  const me = meSchema.parse(await (await server.browser.get("/api/me")).json());
  expect(me.workspaces.map((entry) => entry.id)).toEqual([c, a, b, d]);

  const partial = await server.browser.get("/api/me/workspace-order", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ workspaceIds: [b, a] }),
  });
  expect(partial.status).toBe(200);
  const afterPartial = meSchema.parse(await partial.json());
  expect(afterPartial.workspaces.map((entry) => entry.id)).toEqual([
    b,
    a,
    c,
    d,
  ]);
});
