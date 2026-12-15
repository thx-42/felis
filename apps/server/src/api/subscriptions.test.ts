import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import {
  type Provider,
  providerModelsSchema,
  providerSchema,
  workspaceSchema,
} from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { provider, vaultSecret } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import type { ClaudeAccess } from "../providers/claude/access.ts";
import { createSignedInApp } from "./testing.ts";

const token = "sk-ant-oat01-test-token-abcdefghijklmnopqrstuvwxyz";
type App = Awaited<ReturnType<typeof createSignedInApp>>;

let server: App | undefined;

afterEach(async () => {
  await server?.cleanup();
  server = undefined;
});

function claudeWithVerify(verify: ClaudeAccess["verify"]): ClaudeAccess {
  return { models: async () => ["sonnet", "opus", "haiku"], verify };
}

async function createWorkspace(app: App): Promise<string> {
  const response = await app.browser.post("/api/workspaces", {
    name: "Maison",
    icon: "M",
    locale: "fr",
    timezone: "Europe/Paris",
  });
  return workspaceSchema.parse(await response.json()).id;
}

async function connect(app: App, workspaceId: string, value = token) {
  const response = await app.browser.post(
    `/api/workspaces/${workspaceId}/subscriptions/claude`,
    { token: value },
  );
  return { response, body: await response.json() };
}

function subscriptionPath(app: App, providerId: string): string {
  return join(app.dataDir, "subscriptions", providerId);
}

test("connects once, rejects a duplicate, lists models and removes everything", async () => {
  const app = await createSignedInApp({
    claude: claudeWithVerify(async () => {}),
  });
  server = app;
  const workspaceId = await createWorkspace(app);
  const { response, body } = await connect(app, workspaceId);
  expect(response.status).toBe(201);
  expect(JSON.stringify(body)).not.toContain(token);
  const created: Provider = providerSchema.parse(body);
  expect(created).toMatchObject({
    preset: "claude",
    name: "claude",
    baseUrl: "",
  });
  expect(created.apiKeyRef).toMatch(/^\{\{vault:provider_[0-9a-f]+\}\}$/);
  const directory = await stat(subscriptionPath(app, created.id));
  expect(directory.mode & 0o777).toBe(0o700);

  const rows = app.db.select().from(provider).all();
  expect(rows).toHaveLength(1);
  expect(JSON.stringify(rows)).not.toContain(token);
  expect(app.vault.resolve(workspaceId, String(created.apiKeyRef))).toBe(token);

  const second = await connect(app, workspaceId);
  expect(second.response.status).toBe(409);
  expect(second.body).toMatchObject({ code: "PROVIDER_EXISTS" });
  expect(app.db.select().from(provider).all()).toHaveLength(1);
  expect(app.db.select().from(vaultSecret).all()).toHaveLength(1);

  const fetched = await app.browser.get(`/api/providers/${created.id}/models`);
  const { models } = providerModelsSchema.parse(await fetched.json());
  expect(models).toContain("sonnet");
  expect(models).not.toContain("default");

  const removed = await app.browser.get(
    `/api/workspaces/${workspaceId}/providers/${created.id}`,
    { method: "DELETE" },
  );
  expect(removed.status).toBe(204);
  expect(app.db.select().from(provider).all()).toHaveLength(0);
  expect(app.db.select().from(vaultSecret).all()).toHaveLength(0);
  await expect(stat(subscriptionPath(app, created.id))).rejects.toMatchObject({
    code: "ENOENT",
  });
}, 30_000);

test("rejects a refused token without storing anything", async () => {
  const app = await createSignedInApp({
    claude: claudeWithVerify(async () => {
      throw new AppError(
        "CLAUDE_TOKEN_REFUSED",
        "api:errors.claudeTokenRefused",
      );
    }),
  });
  server = app;
  const workspaceId = await createWorkspace(app);
  const { response, body } = await connect(app, workspaceId);
  expect(response.status).toBe(422);
  expect(body).toMatchObject({ code: "CLAUDE_TOKEN_REFUSED" });
  expect(JSON.stringify(body)).not.toContain(token);
  expect(app.db.select().from(provider).all()).toHaveLength(0);
  expect(app.db.select().from(vaultSecret).all()).toHaveLength(0);
  expect(await readdir(join(app.dataDir, "subscriptions"))).toEqual([]);
});

test("rejects a malformed token before calling Claude", async () => {
  let calls = 0;
  const app = await createSignedInApp({
    claude: claudeWithVerify(async () => {
      calls += 1;
    }),
  });
  server = app;
  const workspaceId = await createWorkspace(app);
  const { response } = await connect(app, workspaceId, "abc");
  expect(response.status).toBe(400);
  expect(calls).toBe(0);
  expect(app.db.select().from(provider).all()).toHaveLength(0);
});
