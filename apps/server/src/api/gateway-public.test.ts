import {
  type GatewayConnection,
  gatewayConnectionSchema,
  gatewayOverviewSchema,
  gatewayPairingSchema,
  imessageBridgeOutboxItemSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { z } from "zod";
import { gatewayChat, gatewayOutbox } from "../db/schema.ts";
import {
  createGatewayApp,
  type TestServer,
  workspaceWithAgent,
} from "./gateway-testing.ts";

const token = "mac-token";
const machineId = "machine-mac";

let server: TestServer;
afterEach(() => server?.cleanup());

async function connectionOf(response: Response): Promise<GatewayConnection> {
  return gatewayConnectionSchema.parse(await response.json());
}

async function whatsappConnection() {
  const built = await createGatewayApp();
  server = built.server;
  const { ws, agentMemberId } = await workspaceWithAgent(server);
  const response = await server.browser.post(
    `/api/workspaces/${ws}/gateway/connections`,
    {
      network: "whatsapp",
      mode: "cloud",
      name: "Cloud",
      agentMemberId,
      config: { phoneNumberId: "123456" },
      secrets: { accessToken: "EA-secret", webhookVerifyToken: "verify" },
    },
  );
  return { ws, connection: await connectionOf(response) };
}

/** An iMessage connection on this Mac, and one on another network. */
async function bridgeConnections() {
  const built = await createGatewayApp({ machine: { token, machineId } });
  server = built.server;
  const { ws, agentMemberId } = await workspaceWithAgent(server);
  const base = `/api/workspaces/${ws}/gateway/connections`;
  const mine = await server.browser.post(base, {
    network: "imessage",
    name: "Mac",
    agentMemberId,
    config: { machineId },
  });
  const other = await server.browser.post(base, {
    network: "whatsapp",
    mode: "phone",
    name: "Numéro",
    agentMemberId,
  });
  return {
    ws,
    connection: await connectionOf(mine),
    whatsapp: await connectionOf(other),
  };
}

const payload = {
  externalMessageId: "m-1",
  externalChatId: "chat-1",
  externalThreadId: "chat-1",
  externalUserId: "+33612345678",
  externalLabel: "+33612345678",
  bodyText: "Bonjour",
  isGroup: false,
  sentAt: 0,
};

function incoming(
  id: string,
  authorization: string | undefined,
  body: unknown = payload,
) {
  return server.app.request(`/gateway/imessage/${id}/incoming`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(authorization ? { authorization } : {}),
    },
    body: JSON.stringify(body),
  });
}

test("a WhatsApp webhook reaches the adapter, with no session at all", async () => {
  const { connection } = await whatsappConnection();
  const verified = await server.app.request(
    `/gateway/whatsapp/${connection.id}?hub.challenge=42`,
  );
  expect(verified.status).toBe(200);
  expect(await verified.json()).toEqual({
    echoed: `/gateway/whatsapp/${connection.id}`,
    method: "GET",
  });

  const event = await server.app.request(`/gateway/whatsapp/${connection.id}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ entry: [] }),
  });
  expect(await event.json()).toMatchObject({ method: "POST" });

  expect((await server.app.request("/gateway/whatsapp/unknown")).status).toBe(
    404,
  );
});

test("the Mac bridge refuses a missing, foreign or wrong-machine token", async () => {
  const { connection, whatsapp } = await bridgeConnections();

  const anonymous = await incoming(connection.id, undefined);
  expect(anonymous.status).toBe(401);
  expect(await anonymous.json()).toMatchObject({ code: "UNAUTHORIZED" });
  expect((await incoming(connection.id, "Bearer nope")).status).toBe(401);
  expect((await incoming(whatsapp.id, `Bearer ${token}`)).status).toBe(403);
});

test("the Mac bridge carries a linked conversation in", async () => {
  const { ws, connection } = await bridgeConnections();
  const chatOf = () =>
    server.db
      .select()
      .from(gatewayChat)
      .where(eq(gatewayChat.connectionId, connection.id))
      .get();

  // An unpaired account gets no answer and no conversation.
  expect((await incoming(connection.id, `Bearer ${token}`)).status).toBe(200);
  expect(chatOf()).toBeUndefined();

  // The external account pairs by sending its code, as on every network.
  const paired = await server.browser.post(
    `/api/workspaces/${ws}/gateway/connections/${connection.id}/pair`,
    {},
  );
  const pairing = gatewayPairingSchema.parse(await paired.json());
  const linking = await incoming(connection.id, `Bearer ${token}`, {
    ...payload,
    externalMessageId: "m-0",
    bodyText: pairing.code,
  });
  expect(linking.status).toBe(200);

  const accepted = await incoming(connection.id, `Bearer ${token}`);
  expect(accepted.status).toBe(200);
  expect(await accepted.json()).toEqual({ ok: true });
  expect(chatOf()?.externalChatId).toBe("chat-1");
});

test("the Mac bridge hands its outbox out and takes the acks", async () => {
  const { connection } = await bridgeConnections();
  const outbox = (path: string, init: RequestInit = {}) =>
    server.app.request(`/gateway/imessage/${connection.id}/${path}`, {
      ...init,
      headers: { authorization: `Bearer ${token}`, ...init.headers },
    });
  expect(await (await outbox("outbox")).json()).toEqual([]);

  server.db
    .insert(gatewayOutbox)
    .values({
      id: "out-1",
      connectionId: connection.id,
      externalChatId: "chat-1",
      bodyText: "Hello",
      attachmentsJson: [],
      status: "pending",
      createdAt: new Date(),
    })
    .run();
  const pending = z
    .array(imessageBridgeOutboxItemSchema)
    .parse(await (await outbox("outbox")).json());
  expect(pending.map((item) => item.id)).toEqual(["out-1"]);

  const acked = await outbox("ack", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id: "out-1", status: "sent" }),
  });
  expect(acked.status).toBe(200);
  expect(
    server.db
      .select()
      .from(gatewayOutbox)
      .where(eq(gatewayOutbox.id, "out-1"))
      .get()?.status,
  ).toBe("sent");

  const invalid = await incoming(connection.id, `Bearer ${token}`, {
    ...payload,
    bodyText: "",
  });
  expect(invalid.status).toBe(400);
});

test("a Mac lists only its own iMessage connections", async () => {
  const { connection } = await bridgeConnections();
  const list = (authorization: string) =>
    server.app.request("/gateway/imessage", { headers: { authorization } });
  expect((await list("Bearer nope")).status).toBe(401);
  expect(await (await list(`Bearer ${token}`)).json()).toEqual([connection.id]);
});

test("the Mac reports missing Full Disk Access on its connection", async () => {
  const { ws, connection } = await bridgeConnections();
  const report = (diskAccess: boolean) =>
    server.app.request(`/gateway/imessage/${connection.id}/status`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ diskAccess }),
    });
  const read = async () =>
    gatewayOverviewSchema
      .parse(
        await (
          await server.browser.get(`/api/workspaces/${ws}/gateway`)
        ).json(),
      )
      .connections.find((row) => row.id === connection.id);
  expect((await report(false)).status).toBe(200);
  expect(await read()).toMatchObject({
    status: "error",
    lastError: "gateway:errors.imessageDiskAccess",
  });
  await report(true);
  expect(await read()).toMatchObject({ status: "connected", lastError: null });
});
