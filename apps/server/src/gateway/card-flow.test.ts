import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { postMessage } from "../chat/post-message.ts";
import { newId } from "../db/id.ts";
import { channel, gatewayConnection, message, thread } from "../db/schema.ts";
import { acceptGatewayCard } from "./card-flow.ts";
import { cleanupScenes, createScene, type Scene } from "./testing.ts";

afterEach(cleanupScenes);

function cardMessage(scene: Scene): string {
  const channelId = newId();
  const threadId = newId();
  scene.db
    .insert(channel)
    .values({
      id: channelId,
      workspaceId: scene.ids.ws,
      kind: "room",
      name: "x",
    })
    .run();
  scene.db
    .insert(thread)
    .values({
      id: threadId,
      channelId,
      title: "x",
      createdByMemberId: scene.ids.ownerMemberId,
      createdAt: new Date(),
    })
    .run();
  return postMessage(scene.db, {
    threadId,
    authorMemberId: scene.ids.mokaMemberId,
    bodyMd: "Je te guide.",
    card: { kind: "gateway", network: "telegram", name: "Telegram de Léo" },
  }).id;
}

test("accepting the card connects the agent, keeps the token out of the chat and tells the agent", async () => {
  const scene = await createScene();
  const messageId = cardMessage(scene);
  const deps = { db: scene.db, gateway: scene.service, runs: scene.runs };
  const card = await acceptGatewayCard(deps, {
    userId: scene.ids.ownerUserId,
    messageId,
    secrets: { botToken: "123:secret-token" },
  });
  const created = scene.db.select().from(gatewayConnection).all();
  expect(created).toHaveLength(1);
  expect(created[0]).toMatchObject({
    id: card.applied,
    network: "telegram",
    agentMemberId: scene.ids.mokaMemberId,
  });
  expect(scene.fake.starts()).toBe(1);
  const rows = scene.db.select().from(message).all();
  expect(JSON.stringify(rows)).not.toContain("secret-token");
  expect(JSON.stringify(created)).not.toContain("secret-token");
  expect(scene.calls.respond.at(-1)?.agents).toEqual([scene.ids.mokaMemberId]);
  const again = await acceptGatewayCard(deps, {
    userId: scene.ids.ownerUserId,
    messageId,
    secrets: { botToken: "123:secret-token" },
  }).catch((error: unknown) => error);
  expect(again).toMatchObject({ code: "GATEWAY_CARD_APPLIED" });
  expect(scene.db.select().from(gatewayConnection).all()).toHaveLength(1);
});

test("a member who may not manage the Gateway creates nothing", async () => {
  const scene = await createScene();
  const messageId = cardMessage(scene);
  const refused = await acceptGatewayCard(
    { db: scene.db, gateway: scene.service, runs: scene.runs },
    { userId: scene.ids.leaUserId, messageId, secrets: { botToken: "1:t" } },
  ).catch((error: unknown) => error);
  expect(refused).toBeInstanceOf(Error);
  expect(scene.db.select().from(gatewayConnection).all()).toHaveLength(0);
  const row = scene.db
    .select()
    .from(message)
    .where(eq(message.id, messageId))
    .get();
  expect(row?.card).not.toHaveProperty("applied");
});
