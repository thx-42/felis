import type { Locale } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { agent, channel, gatewayChat, member, thread } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import type { GatewayConnectionRow, GatewayInboundMessage } from "./types.ts";

export type GatewayChatRow = typeof gatewayChat.$inferSelect;
export type LinkedMember = { memberId: string };
type Db = Pick<Database, "select" | "insert" | "update">;

export function insertThread(
  db: Db,
  input: {
    channelId: string;
    title: string;
    isMain: boolean;
    memberId: string;
    now: Date;
  },
): string {
  const id = newId();
  db.insert(thread)
    .values({
      id,
      channelId: input.channelId,
      title: input.title,
      isMain: input.isMain,
      createdByMemberId: input.memberId,
      createdAt: input.now,
    })
    .run();
  return id;
}

function dmChannelOf(
  db: Db,
  workspaceId: string,
  agentMemberId: string,
  memberId: string,
) {
  return db
    .select()
    .from(channel)
    .where(
      and(
        eq(channel.workspaceId, workspaceId),
        eq(channel.kind, "dm"),
        eq(channel.principalAgentMemberId, agentMemberId),
        eq(channel.dmMemberId, memberId),
      ),
    )
    .get();
}

function dmPlace(
  db: Db,
  connection: GatewayConnectionRow,
  linked: LinkedMember,
  agentMemberId: string,
  msg: GatewayInboundMessage,
  locale: Locale,
  now: Date,
): { channelId: string; threadId: string } {
  const existing = dmChannelOf(
    db,
    connection.workspaceId,
    agentMemberId,
    linked.memberId,
  );
  const title = msg.externalChatTitle?.trim() || connection.name;
  if (existing) {
    return {
      channelId: existing.id,
      threadId: insertThread(db, {
        channelId: existing.id,
        title,
        isMain: false,
        memberId: linked.memberId,
        now,
      }),
    };
  }
  const channelId = newId();
  db.insert(channel)
    .values({
      id: channelId,
      workspaceId: connection.workspaceId,
      kind: "dm",
      principalAgentMemberId: agentMemberId,
      dmMemberId: linked.memberId,
    })
    .run();
  insertThread(db, {
    channelId,
    title: translate(locale, "chat:threads.dmTitle"),
    isMain: true,
    memberId: linked.memberId,
    now,
  });
  return {
    channelId,
    threadId: insertThread(db, {
      channelId,
      title,
      isMain: false,
      memberId: linked.memberId,
      now,
    }),
  };
}

function groupPlace(
  db: Db,
  connection: GatewayConnectionRow,
  linked: LinkedMember,
  agentMemberId: string,
  msg: GatewayInboundMessage,
  now: Date,
): { channelId: string; threadId: string } {
  const name = msg.externalChatTitle?.trim() || connection.name;
  const channelId = newId();
  db.insert(channel)
    .values({
      id: channelId,
      workspaceId: connection.workspaceId,
      kind: "room",
      name,
      principalAgentMemberId: agentMemberId,
    })
    .run();
  return {
    channelId,
    threadId: insertThread(db, {
      channelId,
      title: name,
      isMain: true,
      memberId: linked.memberId,
      now,
    }),
  };
}

/** The felis channel and thread an external chat maps to, created once. */
export function ensureGatewayChat(
  db: Database,
  connection: GatewayConnectionRow,
  linked: LinkedMember,
  msg: GatewayInboundMessage,
  locale: Locale,
): GatewayChatRow | undefined {
  const externalThreadId = msg.externalThreadId ?? "";
  return db.transaction((tx) => {
    const existing = mappedChat(
      tx,
      connection.id,
      msg.externalChatId,
      externalThreadId,
    );
    if (existing) {
      const { chat, isMain } = existing;
      if (chat.isGroup !== (msg.isGroup === true)) return undefined;
      if (!chat.isGroup && existing.dmMemberId !== linked.memberId) {
        // A re-paired external account must never inherit another member's DM.
        tx.delete(gatewayChat).where(eq(gatewayChat.id, chat.id)).run();
      } else {
        if (chat.isGroup || !isMain) return chat;
        // Older connections used the main DM. Leave its history in place.
        const now = new Date();
        const threadId = insertThread(tx, {
          channelId: chat.channelId,
          title: chat.title,
          isMain: false,
          memberId: linked.memberId,
          now,
        });
        return tx
          .update(gatewayChat)
          .set({ threadId, updatedAt: now })
          .where(eq(gatewayChat.id, chat.id))
          .returning()
          .get();
      }
    }
    const agentMemberId = connection.agentMemberId;
    if (!agentMemberId) return undefined;
    const now = new Date();
    const place =
      msg.isGroup === true
        ? groupPlace(tx, connection, linked, agentMemberId, msg, now)
        : dmPlace(tx, connection, linked, agentMemberId, msg, locale, now);
    return tx
      .insert(gatewayChat)
      .values({
        id: newId(),
        connectionId: connection.id,
        externalChatId: msg.externalChatId,
        externalThreadId,
        channelId: place.channelId,
        threadId: place.threadId,
        title: msg.externalChatTitle?.trim() || connection.name,
        isGroup: msg.isGroup === true,
        overrideAgentMemberId: null,
        lastExternalMessageId: null,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
      .get();
  });
}

export function rememberInbound(
  db: Database,
  chat: GatewayChatRow,
  msg: GatewayInboundMessage,
  now: Date,
): void {
  const title = msg.externalChatTitle?.trim();
  db.update(gatewayChat)
    .set({
      lastExternalMessageId: msg.externalMessageId,
      updatedAt: now,
      ...(!chat.title && title ? { title } : {}),
    })
    .where(eq(gatewayChat.id, chat.id))
    .run();
}

export function syncRespondingAgent(
  db: Database,
  chat: GatewayChatRow,
  agentMemberId: string,
): void {
  const room = db
    .select({ kind: channel.kind, principal: channel.principalAgentMemberId })
    .from(channel)
    .where(eq(channel.id, chat.channelId))
    .get();
  if (room?.kind === "room" && room.principal !== agentMemberId) {
    db.update(channel)
      .set({ principalAgentMemberId: agentMemberId })
      .where(eq(channel.id, chat.channelId))
      .run();
  }
}

export function chatOfThread(
  db: Database,
  threadId: string,
): GatewayChatRow | undefined {
  return db
    .select()
    .from(gatewayChat)
    .where(eq(gatewayChat.threadId, threadId))
    .get();
}

export function connectionAgentName(
  db: Database,
  connection: GatewayConnectionRow,
): string {
  const memberId = connection.agentMemberId;
  if (!memberId) return connection.name;
  return (
    db
      .select({ handle: agent.handle })
      .from(member)
      .innerJoin(agent, eq(agent.id, member.agentId))
      .where(eq(member.id, memberId))
      .get()?.handle ?? connection.name
  );
}

function mappedChat(
  tx: Db,
  connectionId: string,
  chatId: string,
  externalThreadId: string,
) {
  return tx
    .select({
      chat: gatewayChat,
      isMain: thread.isMain,
      dmMemberId: channel.dmMemberId,
    })
    .from(gatewayChat)
    .innerJoin(thread, eq(thread.id, gatewayChat.threadId))
    .innerJoin(channel, eq(channel.id, gatewayChat.channelId))
    .where(
      and(
        eq(gatewayChat.connectionId, connectionId),
        eq(gatewayChat.externalChatId, chatId),
        eq(gatewayChat.externalThreadId, externalThreadId),
      ),
    )
    .get();
}
