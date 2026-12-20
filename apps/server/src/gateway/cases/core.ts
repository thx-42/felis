import { and, eq, isNull } from "drizzle-orm";
import { expect } from "vitest";
import {
  channel,
  gatewayChat,
  gatewayLink,
  gatewayPairing,
  message as messageRow,
  thread,
} from "../../db/schema.ts";
import {
  addTelegram,
  createScene,
  fr,
  lastSent,
  message,
  pair,
  send,
  startedChat,
} from "../testing.ts";

export async function defaultDenyCase(): Promise<void> {
  const s = await createScene();
  const connection = addTelegram(s);
  await s.service.startConnection(connection.id);
  const stranger = { externalUserId: "stranger", externalLabel: "Inconnu" };
  await send(s, connection.id, { ...stranger, bodyText: "Bonjour" });
  await send(s, connection.id, { ...stranger, bodyText: "/help" });
  await send(s, connection.id, {
    externalUserId: "other",
    isGroup: true,
    bodyText: "Salut",
  });
  // One private hint for the stranger, whatever they send; nothing in groups.
  expect(s.fake.sent.map((m) => m.bodyText)).toEqual([
    fr("gateway:pairing.howToLink", { name: "moka" }),
  ]);
  expect(s.calls.respond).toEqual([]);
  expect(s.db.select().from(gatewayChat).all()).toEqual([]);
  pair(s, connection.id, s.ids.ownerUserId);
  s.service.updateConnection(s.ids.ws, s.ids.ownerUserId, connection.id, {
    paused: true,
  });
  await send(s, connection.id, { bodyText: "Bonjour" });
  expect(s.calls.respond).toEqual([]);
  expect(s.service.resolveLinkedMember(connection.id, "ext-owner")).toEqual({
    memberId: s.ids.ownerMemberId,
    userId: s.ids.ownerUserId,
  });
}

export async function pairingCodeCase(): Promise<void> {
  const s = await createScene();
  const connection = addTelegram(s);
  await s.service.startConnection(connection.id);
  const pairing = s.service.createPairingCode(
    s.ids.ws,
    s.ids.ownerUserId,
    connection.id,
  );
  expect(pairing.code).toMatch(
    /^[A-Z]{3}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}$/,
  );
  expect(pairing.expiresAt).toBeGreaterThan(Date.now() + 9 * 60_000);
  expect(pairing.expiresAt).toBeLessThanOrEqual(Date.now() + 10 * 60_000);
  expect(s.db.select().from(gatewayPairing).get()?.codeHash).not.toContain(
    pairing.code,
  );
  expect(
    s.service.tryConsumePairing(
      connection.id,
      "ext-owner",
      "Owner",
      ` ${pairing.code.toLowerCase()} `,
    ),
  ).toEqual({ status: "linked", memberId: s.ids.ownerMemberId });
  expect(
    s.service.tryConsumePairing(
      connection.id,
      "ext-other",
      "Other",
      pairing.code,
    ),
  ).toEqual({ status: "none" });
  expect(s.db.select().from(gatewayLink).all()).toMatchObject([
    {
      connectionId: connection.id,
      memberId: s.ids.ownerMemberId,
      externalUserId: "ext-owner",
    },
  ]);
  const expired = s.service.createPairingCode(
    s.ids.ws,
    s.ids.ownerUserId,
    connection.id,
  );
  s.db
    .update(gatewayPairing)
    .set({ expiresAt: new Date(Date.now() - 1000) })
    .where(isNull(gatewayPairing.consumedAt))
    .run();
  expect(
    s.service.tryConsumePairing(connection.id, "ext-new", "New", expired.code),
  ).toEqual({ status: "expired" });
}

export async function pairingInboundCase(): Promise<void> {
  const s = await createScene();
  const connection = addTelegram(s);
  await s.service.startConnection(connection.id);
  const expired = s.service.createPairingCode(
    s.ids.ws,
    s.ids.ownerUserId,
    connection.id,
  );
  s.db
    .update(gatewayPairing)
    .set({ expiresAt: new Date(Date.now() - 1000) })
    .where(isNull(gatewayPairing.consumedAt))
    .run();
  await send(s, connection.id, {
    externalUserId: "ext-new",
    externalLabel: "New",
    bodyText: expired.code,
  });
  expect(lastSent(s)).toBe(fr("gateway:errors.pairingExpired"));
  const fresh = s.service.createPairingCode(
    s.ids.ws,
    s.ids.leaUserId,
    connection.id,
  );
  await send(s, connection.id, {
    externalUserId: "ext-lea",
    externalLabel: "Léa",
    bodyText: fresh.code,
  });
  expect(lastSent(s)).toBe(fr("gateway:pairing.confirmed", { name: "moka" }));
  expect(s.service.resolveLinkedMember(connection.id, "ext-lea")).toEqual({
    memberId: s.ids.leaMemberId,
    userId: s.ids.leaUserId,
  });
}

export async function groupPoliciesCase(): Promise<void> {
  const s = await createScene();
  const connection = addTelegram(s, { groupPolicy: "mention" });
  pair(s, connection.id, s.ids.ownerUserId);
  await s.service.startConnection(connection.id);
  const group = (externalChatId: string, mentionedBot: boolean) =>
    message({ externalChatId, isGroup: true, mentionedBot });
  await send(s, connection.id, group("g-mention", false));
  expect(s.calls.respond).toHaveLength(0);
  await send(s, connection.id, group("g-mention", true));
  expect(s.calls.respond).toHaveLength(1);
  s.service.updateConnection(s.ids.ws, s.ids.ownerUserId, connection.id, {
    groupPolicy: "all",
  });
  await send(s, connection.id, group("g-all", false));
  expect(s.calls.respond).toHaveLength(2);
  s.service.updateConnection(s.ids.ws, s.ids.ownerUserId, connection.id, {
    groupPolicy: "never",
  });
  await send(s, connection.id, group("g-never", true));
  expect(s.calls.respond).toHaveLength(2);
  const rooms = s.db
    .select()
    .from(channel)
    .all()
    .filter((row) => row.kind === "room");
  expect(rooms).toHaveLength(2);
}

export async function legacyDmCase(): Promise<void> {
  const s = await createScene();
  const { connection, chat } = await startedChat(s);
  const main = s.db
    .select()
    .from(thread)
    .where(and(eq(thread.channelId, chat.channelId), eq(thread.isMain, true)))
    .get();
  if (!main) throw new Error("Missing main DM");
  s.db
    .update(gatewayChat)
    .set({ threadId: main.id })
    .where(eq(gatewayChat.id, chat.id))
    .run();
  await send(s, connection.id, { bodyText: "Telegram" });
  const moved = s.db
    .select()
    .from(gatewayChat)
    .where(eq(gatewayChat.id, chat.id))
    .get();
  expect(moved?.threadId).not.toBe(main.id);
  expect(
    s.db
      .select()
      .from(messageRow)
      .where(eq(messageRow.bodyMd, "Telegram"))
      .get()?.threadId,
  ).toBe(moved?.threadId);
}

export async function dmSessionCase(): Promise<void> {
  const s = await createScene();
  const { connection, chat } = await startedChat(s);
  const threadRow = (id: string) =>
    s.db.select().from(thread).where(eq(thread.id, id)).get();
  expect(threadRow(chat.threadId)).toMatchObject({
    isMain: false,
    title: "Maison",
  });
  const main = s.db
    .select()
    .from(thread)
    .where(and(eq(thread.channelId, chat.channelId), eq(thread.isMain, true)))
    .get();
  expect(main?.id).not.toBe(chat.threadId);
  expect(
    s.db
      .select()
      .from(messageRow)
      .where(eq(messageRow.threadId, main?.id ?? ""))
      .all(),
  ).toEqual([]);
  await send(s, connection.id, { bodyText: "Encore" });
  const again = s.db
    .select()
    .from(gatewayChat)
    .where(eq(gatewayChat.id, chat.id))
    .get();
  expect(again?.threadId).toBe(chat.threadId);
  expect(
    s.db
      .select({ body: messageRow.bodyMd })
      .from(messageRow)
      .where(eq(messageRow.threadId, chat.threadId))
      .all()
      .map((row) => row.body),
  ).toEqual(["Bonjour", "Encore"]);
  await send(s, connection.id, {
    externalChatId: "chat-2",
    externalChatTitle: "Famille",
    bodyText: "Salut",
  });
  const other = s.db
    .select()
    .from(gatewayChat)
    .where(
      and(
        eq(gatewayChat.connectionId, connection.id),
        eq(gatewayChat.externalChatId, "chat-2"),
      ),
    )
    .get();
  expect(other?.threadId).not.toBe(chat.threadId);
  expect(threadRow(other?.threadId ?? "")).toMatchObject({
    isMain: false,
    title: "Famille",
  });
}

export async function discordChannelsCase(): Promise<void> {
  const s = await createScene();
  const { id } = addTelegram(s, { network: "discord" });
  expect(() => pair(s, id, s.ids.ownerUserId)).toThrow(
    fr("gateway:errors.discordOffline"),
  );
  await s.service.startConnection(id);
  pair(s, id, s.ids.ownerUserId);
  pair(s, id, s.ids.leaUserId, "lea");
  const group = { externalChatId: "123", isGroup: true };
  await send(s, id, { ...group, bodyText: "/here", externalUserId: "lea" });
  await send(s, id, group);
  expect(s.calls.respond).toHaveLength(0);
  await send(s, id, { ...group, bodyText: "/here" });
  await send(s, id, group);
  await send(s, id, { ...group, externalThreadId: "456" });
  expect(s.calls.respond).toHaveLength(1);
  await send(s, id, { ...group, bodyText: "/unhere" });
  await send(s, id, group);
  expect(s.calls.respond).toHaveLength(1);
  await send(s, id);
  expect(s.calls.respond).toHaveLength(2);
}
