import {
  gatewayConnectionSchema,
  gatewayPairingSchema,
  sessionsSchema,
  threadStateSchema,
} from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { postMessage } from "../chat/post-message.ts";
import { gatewayChat, thread } from "../db/schema.ts";
import { message } from "../gateway/testing.ts";
import {
  createGatewayApp,
  type TestServer,
  workspaceWithAgent,
} from "./gateway-testing.ts";

let server: TestServer;

afterEach(() => server?.cleanup());

async function originOf(threadId: string | undefined) {
  const response = await server.browser.get(
    `/api/threads/${threadId}/messages`,
  );
  return threadStateSchema.parse(await response.json()).sessionOrigin;
}

async function listed(ws: string) {
  const response = await server.browser.get(`/api/workspaces/${ws}/sessions`);
  return sessionsSchema.parse(await response.json()).sessions;
}

/** A workspace with a paired Telegram connection: its sender may write. */
async function telegramConversation() {
  const built = await createGatewayApp();
  server = built.server;
  const { ws, agentMemberId } = await workspaceWithAgent(server);
  const base = `/api/workspaces/${ws}/gateway`;
  const created = await server.browser.post(`${base}/connections`, {
    network: "telegram",
    name: "Maison",
    agentMemberId,
    config: { botUsername: "felis_bot" },
    secrets: { botToken: "123:secret" },
  });
  const connection = gatewayConnectionSchema.parse(await created.json());
  const paired = await server.browser.post(
    `${base}/connections/${connection.id}/pair`,
    {},
  );
  const pairing = gatewayPairingSchema.parse(await paired.json());
  const linked = built.gateway.tryConsumePairing(
    connection.id,
    "ext-owner",
    "Owner",
    pairing.code,
  );
  expect(linked.status).toBe("linked");
  return { ws, agentMemberId, connection, gateway: built.gateway };
}

test("a messaging conversation is listed as its own session with its origin", async () => {
  const { ws, agentMemberId, connection, gateway } =
    await telegramConversation();
  const incoming = (bodyText: string) =>
    gateway.handleInbound(
      connection.id,
      message({ externalChatId: "chat-1", bodyText }),
    );
  await incoming("Bonjour");
  await incoming("Encore");
  const chat = server.db
    .select()
    .from(gatewayChat)
    .where(eq(gatewayChat.connectionId, connection.id))
    .get();
  const sessions = await listed(ws);
  expect(sessions.filter((entry) => entry.origin != null)).toHaveLength(1);
  expect(
    sessions.find((entry) => entry.threadId === chat?.threadId),
  ).toMatchObject({
    title: "Maison",
    kind: "dm",
    isMain: false,
    origin: { network: "telegram", connectionName: "Maison" },
  });
  expect(await originOf(chat?.threadId)).toEqual({
    network: "telegram",
    connectionName: "Maison",
  });
  const main = server.db
    .select()
    .from(thread)
    .where(
      and(eq(thread.channelId, chat?.channelId ?? ""), eq(thread.isMain, true)),
    )
    .get();
  expect(main?.id).not.toBe(chat?.threadId);
  postMessage(server.db, {
    threadId: main?.id ?? "",
    authorMemberId: agentMemberId,
    bodyMd: "Depuis felis",
  });
  const ordinary = (await listed(ws)).find(
    (entry) => entry.threadId === main?.id,
  );
  expect(await originOf(main?.id)).toBeNull();
  expect(ordinary).toMatchObject({ isMain: true, origin: null });
});
