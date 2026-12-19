import {
  type GatewayConnection,
  gatewayConnectionSchema,
  gatewayOverviewSchema,
  gatewayPairingSchema,
} from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import type { FakeAdapter } from "../gateway/testing.ts";
import type { GatewayService } from "../gateway/types.ts";
import {
  addMember,
  createGatewayApp,
  send,
  type TestServer,
  workspaceWithAgent,
} from "./gateway-testing.ts";

let server: TestServer;
let gateway: GatewayService;
let fakes: Map<string, FakeAdapter>;

afterEach(() => server?.cleanup());

async function connectionOf(response: Response): Promise<GatewayConnection> {
  return gatewayConnectionSchema.parse(await response.json());
}

/** An admin's Telegram connection, with its adapter already started. */
async function adminConnection() {
  const built = await createGatewayApp();
  server = built.server;
  gateway = built.gateway;
  fakes = built.fakes;
  const { ws, agentMemberId } = await workspaceWithAgent(server);
  const base = `/api/workspaces/${ws}/gateway`;
  const empty = gatewayOverviewSchema.parse(
    await (await server.browser.get(base)).json(),
  );
  const response = await server.browser.post(`${base}/connections`, {
    network: "telegram",
    name: "Maison",
    agentMemberId,
    config: { botUsername: "felis_bot" },
    secrets: { botToken: "123:secret" },
  });
  expect(response.status).toBe(201);
  const connection = await connectionOf(response);
  const fake = fakes.get(connection.id);
  if (!fake) throw new Error("the adapter was never started");
  return { ws, base, agentMemberId, empty, connection, fake };
}

test("an admin creates a Telegram connection and never sees its token", async () => {
  const { ws, empty, connection, fake } = await adminConnection();
  expect(empty).toMatchObject({
    connections: [],
    canManage: true,
    notifyConnectionId: null,
  });
  expect(connection).toMatchObject({
    name: "Maison",
    status: "connected",
    hasSecret: true,
    groupPolicy: "mention",
  });
  expect(JSON.stringify(connection)).not.toContain("123:secret");
  const name = connection.secretName ?? "";
  expect(server.vault.resolve(ws, `{{vault:${name}}}`)).toBe("123:secret");
  expect(fake.starts()).toBe(1);
});

test("presence preferences are saved without cycling the adapter", async () => {
  const { base, connection, fake } = await adminConnection();
  const config = {
    ...connection.config,
    announceStart: true,
    announceStop: false,
  };
  const response = await send(
    server.browser,
    `${base}/connections/${connection.id}`,
    "PATCH",
    { config },
  );
  expect((await connectionOf(response)).config).toEqual(config);
  expect(fake.stops()).toBe(0);
  expect(fake.starts()).toBe(1);
});

test("pausing stops the adapter, and a new token starts it again", async () => {
  const { ws, base, connection, fake } = await adminConnection();
  const path = `${base}/connections/${connection.id}`;

  const paused = await send(server.browser, path, "PATCH", {
    name: "Bureau",
    paused: true,
  });
  expect(paused.status).toBe(200);
  expect(await connectionOf(paused)).toMatchObject({
    name: "Bureau",
    paused: true,
  });
  expect(fake.stops()).toBe(1);

  const resumed = await send(server.browser, path, "PATCH", {
    paused: false,
    secrets: { botToken: "456:other" },
  });
  const live = await connectionOf(resumed);
  expect(live).toMatchObject({ paused: false, status: "connected" });
  expect(fake.starts()).toBe(2);
  expect(server.vault.resolve(ws, `{{vault:${live.secretName ?? ""}}}`)).toBe(
    "456:other",
  );
});

test("changing one secret keeps the others in the vault", async () => {
  const { ws, base, connection } = await adminConnection();
  const kept = `{{vault:${connection.secretName ?? ""}}}`;
  const response = await send(
    server.browser,
    `${base}/connections/${connection.id}`,
    "PATCH",
    { secrets: { webhookSecret: "other" } },
  );
  expect(response.status).toBe(200);
  expect(server.vault.resolve(ws, kept)).toBe("123:secret");
});

test("pairing, preferring, unlinking, reconnecting and deleting go through the API", async () => {
  const { base, connection, empty, fake } = await adminConnection();
  const self = empty.selfMemberId;
  const paired = await server.browser.post(
    `${base}/connections/${connection.id}/pair`,
    {},
  );
  expect(paired.status).toBe(201);
  const pairing = gatewayPairingSchema.parse(await paired.json());
  expect(pairing.code).toMatch(/^[A-Z]{3}-[A-Z0-9]{4}$/);
  expect(
    gateway.tryConsumePairing(connection.id, "ext-teo", "Teo", pairing.code),
  ).toEqual({ status: "linked", memberId: self });

  const linked = gatewayOverviewSchema.parse(
    await (await server.browser.get(base)).json(),
  );
  expect(linked.connections[0]?.links.map((one) => one.memberId)).toEqual([
    self,
  ]);

  const preferred = await send(server.browser, `${base}/preference`, "PUT", {
    connectionId: connection.id,
  });
  expect(preferred.status).toBe(200);
  expect(
    gatewayOverviewSchema.parse(await (await server.browser.get(base)).json())
      .notifyConnectionId,
  ).toBe(connection.id);

  const auth = await server.browser.get(
    `${base}/connections/${connection.id}/whatsapp-auth`,
  );
  expect(await auth.json()).toEqual({ phase: "idle" });

  const again = await server.browser.post(
    `${base}/connections/${connection.id}/reconnect`,
    {},
  );
  expect(again.status).toBe(200);
  expect(fake.starts()).toBe(2);

  const unlinked = await server.browser.get(
    `${base}/connections/${connection.id}/links/${self}`,
    { method: "DELETE" },
  );
  expect(await unlinked.json()).toEqual({ ok: true });

  const removed = await server.browser.get(
    `${base}/connections/${connection.id}`,
    {
      method: "DELETE",
    },
  );
  expect(await removed.json()).toEqual({ ok: true });
  expect(
    gatewayOverviewSchema.parse(await (await server.browser.get(base)).json())
      .connections,
  ).toEqual([]);
});

test("a member runs a personal WhatsApp agent and pairs on a shared one", async () => {
  const {
    ws,
    base,
    agentMemberId,
    connection: shared,
  } = await adminConnection();
  const lea = await addMember(server, ws);

  const refused = await lea.post(`${base}/connections`, {
    network: "telegram",
    name: "Le mien",
    agentMemberId,
  });
  expect(refused.status).toBe(403);
  expect(await refused.json()).toMatchObject({ code: "FORBIDDEN" });

  const personal = await connectionOf(
    await lea.post(`${base}/connections`, {
      network: "whatsapp",
      mode: "agent",
      name: "Mon WhatsApp",
      agentMemberId,
    }),
  );
  expect(personal.ownerMemberId).toEqual(expect.any(String));
  expect(personal.groupPolicy).toBe("never");

  const overview = gatewayOverviewSchema.parse(
    await (await lea.get(base)).json(),
  );
  expect(overview.canManage).toBe(false);
  expect(overview.connections.map((one) => one.id)).toEqual(
    expect.arrayContaining([shared.id, personal.id]),
  );

  const paired = await lea.post(`${base}/connections/${shared.id}/pair`, {});
  const pairing = gatewayPairingSchema.parse(await paired.json());
  expect(
    gateway.tryConsumePairing(shared.id, "ext-lea", "Léa", pairing.code).status,
  ).toBe("linked");
  const preferred = await send(lea, `${base}/preference`, "PUT", {
    connectionId: shared.id,
  });
  expect(preferred.status).toBe(200);
  expect(
    (await lea.get(`${base}/connections/${shared.id}/whatsapp-auth`)).status,
  ).toBe(403);
  expect(
    (await lea.post(`${base}/connections/${shared.id}/reconnect`, {})).status,
  ).toBe(403);
});
