import type { Dm, DmResponse, DmThread } from "@felis/shared";
import { and, asc, eq, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { loadAgentForUser } from "../agents/create-agent.ts";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { agent, channel, member, thread } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { lastPreview } from "./preview.ts";
import { isMuted, unreadCount } from "./unread.ts";

function membership(
  db: Database,
  workspaceId: string,
  identity: { userId: string } | { agentId: string },
): typeof member.$inferSelect {
  const owner =
    "userId" in identity
      ? eq(member.userId, identity.userId)
      : eq(member.agentId, identity.agentId);
  const row = db
    .select()
    .from(member)
    .where(and(eq(member.workspaceId, workspaceId), owner))
    .get();
  if (!row) {
    throw new AppError("NOT_FOUND", "chat:errors.memberNotFound");
  }
  return row;
}

function firstThread(db: Database, channelId: string): string {
  const row = db
    .select({ id: thread.id })
    .from(thread)
    .where(and(eq(thread.channelId, channelId), eq(thread.isMain, true)))
    .get();
  if (!row) {
    throw new AppError("NOT_FOUND", "chat:errors.dmThreadNotFound");
  }
  return row.id;
}

/** For someone who may open the agent: their private conversation with it. */
export function openDm(
  db: Database,
  userId: string,
  agentId: string,
  /** Another workspace than its home: where a visitor's workflows work. */
  at?: string,
): DmResponse {
  const found = loadAgentForUser(db, userId, agentId);
  return openDmAt(db, userId, agentId, at ?? found.workspaceId);
}

/** The same, once the caller checked that the agent works for this human. */
export function openDmAt(
  db: Database,
  userId: string,
  agentId: string,
  workspaceId: string,
): DmResponse {
  const userMember = membership(db, workspaceId, { userId });
  const agentMember = membership(db, workspaceId, { agentId });

  const existing = db
    .select({ id: channel.id })
    .from(channel)
    .where(
      and(
        eq(channel.workspaceId, workspaceId),
        eq(channel.kind, "dm"),
        eq(channel.principalAgentMemberId, agentMember.id),
        eq(channel.dmMemberId, userMember.id),
      ),
    )
    .get();
  if (existing) {
    return {
      channelId: existing.id,
      threadId: firstThread(db, existing.id),
    };
  }

  const channelId = newId();
  const threadId = newId();
  const locale = workspaceLocale(db, workspaceId);
  db.transaction((tx) => {
    tx.insert(channel)
      .values({
        id: channelId,
        workspaceId,
        kind: "dm",
        principalAgentMemberId: agentMember.id,
        dmMemberId: userMember.id,
      })
      .run();
    tx.insert(thread)
      .values({
        id: threadId,
        channelId,
        title: translate(locale, "chat:threads.dmTitle"),
        isMain: true,
        createdByMemberId: userMember.id,
        createdAt: new Date(),
      })
      .run();
  });
  return { channelId, threadId };
}

function threadSummaries(
  db: Database,
  channelId: string,
  userMemberId: string,
): DmThread[] {
  return (
    db
      .select({
        id: thread.id,
        title: thread.title,
        main: thread.isMain,
        temporary: thread.temporary,
      })
      .from(thread)
      // A workflow's agent works in hidden threads, opened from its runs; an
      // artifact is made on its own page (D-241).
      .where(
        and(
          eq(thread.channelId, channelId),
          isNull(thread.workflowRunId),
          eq(thread.hidden, false),
          eq(thread.forArtifact, false),
        ),
      )
      .orderBy(asc(thread.createdAt), asc(thread.id))
      .all()
      .map((row) => ({
        id: row.id,
        title: row.title,
        main: row.main,
        ...(row.main && !row.temporary && { preview: lastPreview(db, row.id) }),
        ...(row.temporary && { temporary: true }),
        // A temporary thread never calls anyone back to it.
        unread: row.temporary ? 0 : unreadCount(db, row.id, userMemberId),
      }))
  );
}

export function listDms(db: Database, userId: string): Dm[] {
  const agentMember = alias(member, "agent_member");
  const rows = db
    .select({
      channelId: channel.id,
      workspaceId: channel.workspaceId,
      agentId: agentMember.agentId,
      userMemberId: member.id,
    })
    .from(channel)
    .innerJoin(member, eq(member.id, channel.dmMemberId))
    .innerJoin(agentMember, eq(agentMember.id, channel.principalAgentMemberId))
    .innerJoin(
      agent,
      // Where a visitor's workflows work is not a conversation to list.
      and(
        eq(agent.id, agentMember.agentId),
        eq(agent.workspaceId, channel.workspaceId),
      ),
    )
    .where(
      and(
        eq(channel.kind, "dm"),
        eq(member.userId, userId),
        // Back with the agent, if its deletion is undone (D-240).
        isNull(agent.retiredAt),
      ),
    )
    .orderBy(asc(channel.id))
    .all();

  return rows.map((row) => {
    if (!row.agentId) {
      throw new AppError("MEMBER_INVALID", "chat:errors.dmAgentInvalid");
    }
    const threads = threadSummaries(db, row.channelId, row.userMemberId);
    return {
      channelId: row.channelId,
      workspaceId: row.workspaceId,
      agentId: row.agentId,
      muted: isMuted(db, row.channelId, row.userMemberId),
      unread: threads.reduce((total, entry) => total + entry.unread, 0),
      threads,
    };
  });
}
