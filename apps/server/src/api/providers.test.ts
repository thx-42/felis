import { createServer, type Server } from "node:http";
import {
  providerModelsSchema,
  providerSchema,
  providerTestSchema,
  workspaceSchema,
} from "@felis/shared";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  test,
} from "vitest";
import { provider, vaultSecret } from "../db/schema.ts";
import { createSignedInApp } from "./testing.ts";

const apiKey = "sk-test-secret-123";
const models = ["model-a", "model-b"];
let providerServer: Server;
let baseUrl: string;
let server: Awaited<ReturnType<typeof createSignedInApp>>;

beforeAll(async () => {
  providerServer = createServer((request, response) => {
    const authorized = request.headers.authorization === `Bearer ${apiKey}`;
    if (request.url !== "/v1/models") {
      response.writeHead(404).end();
      return;
    }
    if (!authorized) {
      response
        .writeHead(401, { "content-type": "application/json" })
        .end(JSON.stringify({ error: "unauthorized" }));
      return;
    }
    response
      .writeHead(200, { "content-type": "application/json" })
      .end(JSON.stringify({ data: models.map((id) => ({ id })) }));
  });
  await new Promise<void>((resolve, reject) => {
    providerServer.once("error", reject);
    providerServer.listen(0, "127.0.0.1", () => resolve());
  });
  const address = providerServer.address();
  if (!address || typeof address === "string") {
    throw new Error("Écoutez le faux fournisseur sur un port TCP.");
  }
  baseUrl = `http://127.0.0.1:${address.port}/v1`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    providerServer.close((error) => (error ? reject(error) : resolve()));
  });
});

beforeEach(async () => {
  server = await createSignedInApp();
});

afterEach(async () => {
  await server.cleanup();
});

async function createWorkspace(): Promise<string> {
  const response = await server.browser.post("/api/workspaces", {
    name: "Maison",
    icon: "M",
    locale: "fr",
    timezone: "Europe/Paris",
  });
  return workspaceSchema.parse(await response.json()).id;
}

async function addProvider(workspaceId: string, key = apiKey) {
  const response = await server.browser.post(
    `/api/workspaces/${workspaceId}/providers`,
    { preset: "openai-compatible", name: "local", baseUrl, apiKey: key },
  );
  return { response, body: await response.json() };
}

test("keeps the key private, lists models and deletes the provider and its secret", async () => {
  const workspaceId = await createWorkspace();
  const { response, body } = await addProvider(workspaceId);
  expect(response.status).toBe(201);
  expect(JSON.stringify(body)).not.toContain(apiKey);
  const created = providerSchema.parse(body);
  expect(created).toMatchObject({
    preset: "openai-compatible",
    name: "local",
    baseUrl,
  });
  expect(created.apiKeyRef).toMatch(/^\{\{vault:provider_[0-9a-f]+\}\}$/);
  const apiKeyRef = String(created.apiKeyRef);
  expect(server.vault.resolve(workspaceId, apiKeyRef)).toBe(apiKey);

  const rows = server.db.select().from(provider).all();
  expect(rows).toHaveLength(1);
  expect(JSON.stringify(rows)).not.toContain(apiKey);
  const listed = await server.browser.get(
    `/api/workspaces/${workspaceId}/providers`,
  );
  expect(await listed.json()).toEqual([created]);

  const tested = await server.browser.post(
    `/api/providers/${created.id}/test`,
    {},
  );
  expect(tested.status).toBe(200);
  expect(providerTestSchema.parse(await tested.json())).toEqual({
    ok: true,
    models,
  });
  const fetched = await server.browser.get(
    `/api/providers/${created.id}/models`,
  );
  expect(providerModelsSchema.parse(await fetched.json())).toEqual({ models });

  const removed = await server.browser.get(
    `/api/workspaces/${workspaceId}/providers/${created.id}`,
    { method: "DELETE" },
  );
  expect(removed.status).toBe(204);
  expect(server.db.select().from(provider).all()).toHaveLength(0);
  expect(server.db.select().from(vaultSecret).all()).toHaveLength(0);
  expect(() =>
    server.vault.resolve(workspaceId, String(created.apiKeyRef)),
  ).toThrow(expect.objectContaining({ code: "SECRET_NOT_FOUND" }));
});

test("rejects a refused key without storing anything", async () => {
  const workspaceId = await createWorkspace();
  const { response, body } = await addProvider(workspaceId, "sk-refusée");
  expect(response.status).toBe(422);
  expect(JSON.stringify(body)).not.toContain("sk-refusée");
  expect(server.db.select().from(provider).all()).toHaveLength(0);
  expect(server.db.select().from(vaultSecret).all()).toHaveLength(0);
});

test("names a provider after its preset when the name is left out", async () => {
  const workspaceId = await createWorkspace();
  const add = () =>
    server.browser.post(`/api/workspaces/${workspaceId}/providers`, {
      preset: "openai-compatible",
      baseUrl,
      apiKey,
    });

  const first = providerSchema.parse(await (await add()).json());
  const second = providerSchema.parse(await (await add()).json());
  const third = providerSchema.parse(await (await add()).json());

  expect([first.name, second.name, third.name]).toEqual([
    "openai-compatible",
    "openai-compatible-2",
    "openai-compatible-3",
  ]);
});

test("answers 404 for an unknown workspace", async () => {
  const response = await server.browser.post(
    "/api/workspaces/inconnu/providers",
    { preset: "openai-compatible", name: "local", baseUrl, apiKey },
  );
  expect(response.status).toBe(404);
  expect(server.db.select().from(provider).all()).toHaveLength(0);
});

test("lends the providers set up before the first workspace to it", async () => {
  const space = workspaceSchema.parse(
    await (await server.browser.post("/api/me/space", {})).json(),
  );
  const added = await addProvider(space.id);
  const { id: providerId } = providerSchema.parse(added.body);

  const response = await server.browser.post("/api/workspaces", {
    name: "Maison",
    icon: "M",
    locale: "fr",
    timezone: "Europe/Paris",
    takeSpaceProviders: true,
  });
  const { id } = workspaceSchema.parse(await response.json());

  const listed = await server.browser.get(`/api/workspaces/${id}/providers`);
  const [lent] = providerSchema.array().parse(await listed.json());
  expect(lent?.lent).toMatchObject({
    sourceId: providerId,
    mine: true,
    ownerOnly: true,
  });
  // The loan opens the same models; the account stays in the space.
  const found = await server.browser.get(`/api/providers/${lent?.id}/models`);
  expect(providerModelsSchema.parse(await found.json()).models).toEqual(models);
  const left = await server.browser.get(
    `/api/workspaces/${space.id}/providers`,
  );
  expect(await left.json()).toMatchObject([{ id: providerId }]);
});
