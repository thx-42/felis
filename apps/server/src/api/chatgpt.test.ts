import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import {
  chatgptConnectionSchema,
  providerModelsSchema,
  subscriptionStatusSchema,
  workspaceSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { member, user } from "../db/schema.ts";
import { subscriptionDir } from "../providers/subscriptions.ts";
import { hideOwner } from "./chatgpt.ts";
import { createSignedInApp } from "./testing.ts";

type Server = Awaited<ReturnType<typeof createSignedInApp>>;
let server: Server;

afterEach(async () => {
  await server.cleanup();
});

const fake = createRequire(import.meta.url).resolve(
  "../providers/codex/fake-app-server.ts",
);

async function setUp() {
  server = await createSignedInApp({ codexCommand: [process.execPath, fake] });
  const response = await server.browser.post("/api/workspaces", {
    name: "Maison",
    icon: "M",
    locale: "fr",
    timezone: "Europe/Paris",
  });
  return workspaceSchema.parse(await response.json()).id;
}

async function status(providerId: string) {
  const response = await server.browser.get(
    `/api/providers/${providerId}/subscription`,
  );
  return subscriptionStatusSchema.parse(await response.json());
}

async function until(providerId: string, state: string) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const current = await status(providerId);
    if (current.state === state) return current;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`Jamais « ${state} »`);
}

test("connects ChatGPT by device code, then shows account, quotas and models", async () => {
  const workspaceId = await setUp();
  const response = await server.browser.post(
    `/api/workspaces/${workspaceId}/subscriptions/chatgpt`,
    {},
  );
  expect(response.status).toBe(201);
  const { providerId, login } = chatgptConnectionSchema.parse(
    await response.json(),
  );
  expect(login).toEqual({
    verificationUrl: "https://auth.openai.com/codex/device",
    userCode: "K7QF-2M9D",
  });
  const connected = await until(providerId, "connected");
  expect(connected).toMatchObject({
    email: "teo@example.test",
    plan: "plus",
    quotas: { primary: { usedPercent: 62, windowMinutes: 300 } },
  });
  const models = await server.browser.get(
    `/api/providers/${providerId}/models`,
  );
  expect(providerModelsSchema.parse(await models.json())).toEqual({
    models: ["gpt-6.2-sol"],
  });
  const again = await server.browser.post(
    `/api/workspaces/${workspaceId}/subscriptions/chatgpt`,
    {},
  );
  expect(again.status).toBe(409);
  // Another member may see it, not sign everyone out of it.
  const lea = await server.signInSecondAccount();
  const userId =
    server.db.select().from(user).where(eq(user.handle, "lea")).get()?.id ?? "";
  server.db
    .insert(member)
    .values({ id: "lea-seat", workspaceId, userId, role: "member" })
    .run();
  for (const action of ["login", "logout"]) {
    const path = `/api/providers/${providerId}/subscription/${action}`;
    expect((await lea.post(path, {})).status).toBe(403);
  }
  const out = await server.browser.post(
    `/api/providers/${providerId}/subscription/logout`,
    {},
  );
  expect(out.status).toBe(204);
  expect(await status(providerId)).toEqual({ state: "disconnected" });
}, 30_000);

test("deleting a ChatGPT provider stops its app-server before removing files", async () => {
  const workspaceId = await setUp();
  const response = await server.browser.post(
    `/api/workspaces/${workspaceId}/subscriptions/chatgpt`,
    {},
  );
  const { providerId } = chatgptConnectionSchema.parse(await response.json());
  await until(providerId, "connected");
  const directory = subscriptionDir(server.dataDir, providerId);
  expect(existsSync(directory)).toBe(true);
  expect(server.codex?.running(providerId)).toBe(true);
  const removed = await server.browser.get(
    `/api/workspaces/${workspaceId}/providers/${providerId}`,
    { method: "DELETE" },
  );
  expect(removed.status).toBe(204);
  expect(server.codex?.running(providerId)).toBe(false);
  expect(existsSync(directory)).toBe(false);
}, 30_000);

test("a lent account tells its owner's address, plan and login code to no one else", () => {
  const quotas = {
    primary: { usedPercent: 62, windowMinutes: 300, resetsAt: null },
    secondary: null,
  };
  const connected = {
    state: "connected",
    email: "teo@example.test",
    plan: "plus",
    quotas,
  } as const;
  expect(hideOwner(connected, true)).toEqual({
    state: "connected",
    email: null,
    plan: null,
    quotas: null,
  });
  expect(hideOwner(connected, false)).toMatchObject({ email: null, quotas });
  const pending = {
    state: "pending",
    login: {
      verificationUrl: "https://auth.openai.com/codex/device",
      userCode: "K7QF-2M9D",
    },
  } as const;
  expect(hideOwner(pending, false)).toEqual({ state: "disconnected" });
});
