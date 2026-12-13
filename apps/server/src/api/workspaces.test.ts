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

test("creates a workspace and lists it for its owner", async () => {
  const created = await server.browser.post("/api/workspaces", input);
  expect(created.status).toBe(201);
  const { id } = workspaceSchema.parse(await created.json());

  const me = meSchema.parse(await (await server.browser.get("/api/me")).json());
  expect(me.user).toMatchObject({ handle: "teo", displayName: "Teo" });
  expect(me.workspaces).toEqual([{ id, ...input, color: "#7b93ff" }]);
});

test("keeps the colour given at creation", async () => {
  const created = await server.browser.post("/api/workspaces", {
    ...input,
    color: "#34d399",
  });
  expect(created.status).toBe(201);
  const { id } = workspaceSchema.parse(await created.json());

  const me = meSchema.parse(await (await server.browser.get("/api/me")).json());
  expect(me.workspaces).toEqual([{ id, ...input, color: "#34d399" }]);
});

test("rejects an invalid colour or time zone without creating a workspace", async () => {
  for (const invalid of [{ color: "#000000" }, { timezone: "Mars/Olympus" }]) {
    const response = await server.browser.post("/api/workspaces", {
      ...input,
      ...invalid,
    });
    expect(response.status, JSON.stringify(invalid)).toBe(400);
    expect(server.db.select().from(workspace).all()).toHaveLength(0);
  }
});

test("refuses anonymous requests", async () => {
  const anonymous = createBrowser(server.app, testOrigin);
  expect((await anonymous.get("/api/me")).status).toBe(401);
  const response = await anonymous.post("/api/workspaces", input);
  expect(response.status).toBe(401);
});

test("accepts a single character as icon, nothing longer", async () => {
  const flag = await server.browser.post("/api/workspaces", {
    ...input,
    icon: "🇫🇷",
  });
  expect(flag.status).toBe(201);
  const zalgo = `a${"\u0301".repeat(40)}`;
  for (const icon of ["AB", "🏠🏠", zalgo]) {
    const response = await server.browser.post("/api/workspaces", {
      ...input,
      icon,
    });
    expect(response.status).toBe(400);
  }
  expect(server.db.select().from(workspace).all()).toHaveLength(1);
});
