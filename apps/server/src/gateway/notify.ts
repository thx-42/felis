import { and, desc, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import {
  channel,
  gatewayChat,
  gatewayConnection,
  gatewayLink,
  gatewayPreference,
  member,
} from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { chatOfThread, connectionAgentName } from "./conversation.ts";
import type { RuntimeDeps } from "./runtime-base.ts";
import { sendToChat } from "./send.ts";

import type { GatewayAdapter } from "./types.ts";

export type NotifyDeps = {
  db: Database;
  origin: string;
  adapterFor(connectionId: string): GatewayAdapter | undefined;
};

export type MemberNotice = { title: string; body: string; url: string };

function memberOf(db: Database, workspaceId: string, userId: string) {
  return db
    .select({ id: member.id })
    .from(member)
    .where(and(eq(member.workspaceId, workspaceId), eq(member.userId, userId)))
    .get();
}

function preferredConnection(
  db: Database,
  workspaceId: string,
  memberId: string,
) {
  const preference = db
    .select({ connectionId: gatewayPreference.connectionId })
    .from(gatewayPreference)
    .where(
      and(
        eq(gatewayPreference.workspaceId, workspaceId),
        eq(gatewayPreference.memberId, memberId),
      ),
    )
    .get();
  if (!preference?.connectionId) return undefined;
  const connection = db
    .select()
    .from(gatewayConnection)
    .where(
      and(
        eq(gatewayConnection.id, preference.connectionId),
        eq(gatewayConnection.workspaceId, workspaceId),
      ),
    )
    .get();
  return connection && !connection.paused ? connection : undefined;
}

function linkedDmChat(db: Database, connectionId: string, memberId: string) {
  const link = db
    .select({ id: gatewayLink.id })
    .from(gatewayLink)
    .where(
      and(
        eq(gatewayLink.connectionId, connectionId),
        eq(gatewayLink.memberId, memberId),
      ),
    )
    .get();
  if (!link) return undefined;
  return db
    .select({
      externalChatId: gatewayChat.externalChatId,
      externalThreadId: gatewayChat.externalThreadId,
    })
    .from(gatewayChat)
    .innerJoin(channel, eq(channel.id, gatewayChat.channelId))
    .where(
      and(
        eq(gatewayChat.connectionId, connectionId),
        eq(gatewayChat.isGroup, false),
        eq(channel.kind, "dm"),
        eq(channel.dmMemberId, memberId),
      ),
    )
    .orderBy(desc(gatewayChat.updatedAt), desc(gatewayChat.id))
    .get();
}

/** Forwards a felis notice to the member's chosen, linked, running chat. */
export async function notifyMember(
  deps: NotifyDeps,
  workspaceId: string,
  userId: string,
  notice: MemberNotice,
): Promise<void> {
  const db = deps.db;
  // Gateway threads already receive the full turn/approval via onTurn.
  const threadMatch = /\/t\/([^/?#]+)/.exec(notice.url);
  if (threadMatch?.[1] && chatOfThread(db, threadMatch[1])) return;
  const me = memberOf(db, workspaceId, userId);
  if (!me) return;
  const connection = preferredConnection(db, workspaceId, me.id);
  if (!connection) return;
  const chat = linkedDmChat(db, connection.id, me.id);
  if (!chat) return;
  const adapter = deps.adapterFor(connection.id);
  if (!adapter) return;
  const body = `${notice.title}\n${notice.body}\n${deps.origin}${notice.url}`;
  await adapter.send({ ...chat, bodyText: body });
}

/** One private destination per paired member, never a public channel. */
export async function announcePresence(
  deps: RuntimeDeps,
  connectionId: string,
  adapter: GatewayAdapter,
  online: boolean,
): Promise<void> {
  const { db, logger } = deps;
  const connection = db
    .select()
    .from(gatewayConnection)
    .where(eq(gatewayConnection.id, connectionId))
    .get();
  if (!connection?.configJson[online ? "announceStart" : "announceStop"])
    return;
  const locale = workspaceLocale(db, connection.workspaceId);
  const body = translate(
    locale,
    online ? "gateway:presence.online" : "gateway:presence.offline",
    { name: connectionAgentName(db, connection) },
  );
  const links = db
    .select()
    .from(gatewayLink)
    .where(eq(gatewayLink.connectionId, connectionId))
    .all();
  await Promise.all(
    links.map(async (link) => {
      if (
        connection.ownerMemberId &&
        connection.ownerMemberId !== link.memberId
      )
        return;
      const chat = linkedDmChat(db, connectionId, link.memberId);
      if (!chat) return;
      try {
        await sendToChat(adapter, chat, body);
      } catch (error) {
        logger.warn(
          { err: error, connectionId },
          "Gateway presence delivery failed",
        );
      }
    }),
  );
}
