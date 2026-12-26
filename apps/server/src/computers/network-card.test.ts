import type { SpawnerRequest } from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { postMessage } from "../chat/post-message.ts";
import { newId } from "../db/id.ts";
import { channel, computer, message, thread } from "../db/schema.ts";
import { cleanupScenes, createScene } from "../gateway/testing.ts";
import type { SpawnerLink } from "./link.ts";
import { acceptNetworkCard } from "./network-card.ts";
import { addComputer } from "./rows.ts";
import { createComputers } from "./service.ts";

afterEach(cleanupScenes);

test("only who may set up the workspace opens the local network", async () => {
  const { db, ids, runs, calls } = await createScene();
  const asked: SpawnerRequest[] = [];
  const link = {
    request: async (request: SpawnerRequest) => asked.push(request),
  } as unknown as SpawnerLink;
  const computers = createComputers({ db, link, notify: () => undefined });
  const computerId = addComputer(db, ids.ws);
  const channelId = newId();
  const threadId = newId();
  db.insert(channel)
    .values({ id: channelId, workspaceId: ids.ws, kind: "room", name: "x" })
    .run();
  db.insert(thread)
    .values({
      id: threadId,
      channelId,
      title: "x",
      createdByMemberId: ids.ownerMemberId,
      createdAt: new Date(),
    })
    .run();
  const { id: messageId } = postMessage(db, {
    threadId,
    authorMemberId: ids.mokaMemberId,
    bodyMd: "Il me faut ton réseau.",
    card: { kind: "local_network" },
  });
  const accept = (userId: string) =>
    acceptNetworkCard(
      { db, computers, runs },
      { userId, messageId, computerId },
    );
  const open = () =>
    db.select().from(computer).where(eq(computer.id, computerId)).get()
      ?.localNetwork;

  await expect(accept(ids.leaUserId)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  expect(open()).toBe(false);
  expect(
    db.select().from(message).where(eq(message.id, messageId)).get()?.card,
  ).toEqual({ kind: "local_network" });
  expect(calls.respond).toHaveLength(0);

  await accept(ids.ownerUserId);
  expect(open()).toBe(true);
  expect(calls.respond.at(-1)?.agents).toEqual([ids.mokaMemberId]);
});
