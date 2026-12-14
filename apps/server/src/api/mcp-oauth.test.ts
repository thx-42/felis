import {
  mcpAccessSchema,
  mcpConnectSchema,
  mcpServerListSchema,
  mcpServerStatusSchema,
  workspaceSchema,
} from "@felis/shared";
import { afterEach, beforeEach, expect, test } from "vitest";
import { newId } from "../db/id.ts";
import { provider, vaultSecret } from "../db/schema.ts";
import { startMcpOAuthServer } from "../mcp/testing/oauth-server.ts";
import { createSignedInApp, testOrigin } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
let remote: Awaited<ReturnType<typeof startMcpOAuthServer>> | undefined;
let base: string;
let workspaceId: string;

beforeEach(async () => {
  server = await createSignedInApp();
  workspaceId = workspaceSchema.parse(
    await (
      await server.browser.post("/api/workspaces", {
        name: "Maison",
        icon: "M",
        locale: "fr",
        timezone: "Europe/Paris",
      })
    ).json(),
  ).id;
  base = `/api/workspaces/${workspaceId}`;
});

afterEach(async () => {
  await server.cleanup();
  await remote?.close();
});

async function add(oauth: { clientId?: string }, registration = true) {
  remote = await startMcpOAuthServer({ registration });
  const response = await server.browser.post(`${base}/mcp-servers`, {
    name: "notes",
    title: "Notes",
    config: { kind: "remote", url: remote.url, headers: {}, oauth },
  });
  expect(response.status).toBe(201);
  return remote;
}

async function list() {
  const response = await server.browser.get(`${base}/mcp-servers`);
  return mcpServerListSchema.parse(await response.json()).servers;
}

const connect = () =>
  server.browser.post(`${base}/mcp-servers/notes/connect`, {});

async function authorizationUrl(): Promise<URL> {
  const answer = mcpConnectSchema.parse(await (await connect()).json());
  return new URL(answer.url ?? "");
}

async function comeBack(url: URL, code: string) {
  const state = url.searchParams.get("state") ?? "";
  const response = await server.browser.get(
    `/api/mcp/oauth/callback?code=${code}&state=${state}`,
  );
  expect(response.status).toBe(302);
  return response.headers.get("location") ?? "";
}

const secrets = () =>
  server.db
    .select({ name: vaultSecret.name })
    .from(vaultSecret)
    .all()
    .map((row) => row.name)
    .sort();

test("connects with OAuth, keeping the tokens in the vault only", async () => {
  const oauth = await add({});
  expect(await list()).toMatchObject([{ state: "connect", tools: [] }]);
  const url = await authorizationUrl();
  expect(url.searchParams.get("client_id")).toBe("registered-client");
  expect(url.searchParams.get("redirect_uri")).toBe(
    `${testOrigin}/api/mcp/oauth/callback`,
  );
  const location = await comeBack(url, oauth.approve(url));
  expect(location).toBe(
    `/w/${workspaceId}/settings?section=mcp&result=connected&server=notes`,
  );
  const servers = await list();
  expect(servers).toMatchObject([
    { state: "connected", tools: [{ name: "echo" }] },
  ]);
  expect(JSON.stringify(servers)).not.toContain("access-1");
  expect(secrets()).toEqual([
    "mcp-notes_oauth-client",
    "mcp-notes_oauth-tokens",
  ]);
  // Each authorization comes back once.
  expect(await comeBack(url, "good-code")).toContain("result=expired");
});

test("renews an expired token by itself, and forgets it with the server", async () => {
  const oauth = await add({});
  const url = await authorizationUrl();
  await comeBack(url, oauth.approve(url));
  oauth.expire();
  const checked = await server.browser.post(
    `${base}/mcp-servers/notes/check`,
    {},
  );
  expect(mcpServerStatusSchema.parse(await checked.json()).state).toBe(
    "connected",
  );
  expect(oauth.issued()).toBe(2);
  await server.browser.get(`${base}/mcp-servers/notes`, { method: "DELETE" });
  expect(secrets().filter((name) => name.startsWith("mcp-"))).toEqual([]);
});

test("says a wrong code failed", async () => {
  await add({});
  const url = await authorizationUrl();
  expect(await comeBack(url, "bad-code")).toContain("result=failed");
  expect(await list()).toMatchObject([{ state: "connect" }]);
});

test("asks for a client ID when the service registers nobody", async () => {
  await add({}, false);
  const refused = await connect();
  expect(refused.status).toBe(502);
  expect(await refused.text()).toContain("ID client");
});

test("uses the client ID a human typed", async () => {
  await add({ clientId: "mine" }, false);
  expect((await authorizationUrl()).searchParams.get("client_id")).toBe("mine");
});

test("gives a server to an agent, and drops unknown ones", async () => {
  await add({});
  server.db
    .insert(provider)
    .values({
      id: newId(),
      workspaceId,
      preset: "openrouter",
      name: "openrouter",
      baseUrl: "https://example.test/v1",
      apiKeyRef: server.vault.set(workspaceId, "key", "sk-test"),
    })
    .run();
  const created = await server.browser.post(`${base}/agents`, {
    handle: "moka",
    name: "Moka",
    description: "",
    appearance: { hue: 240, pattern: "solid" },
    provider: "openrouter",
    model: "m",
    body: "Tu es Moka.",
  });
  expect(created.status).toBe(201);
  const read = async () =>
    mcpAccessSchema.parse(
      await (await server.browser.get(`${base}/mcp-access`)).json(),
    ).agents;
  const [agent] = await read();
  await server.browser.get(`${base}/mcp-access/${agent?.memberId}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      mcp: [{ server: "notes", tools: { echo: "ask" } }, { server: "ghost" }],
    }),
  });
  expect(await read()).toMatchObject([
    { handle: "moka", mcp: [{ server: "notes", tools: { echo: "ask" } }] },
  ]);
});
