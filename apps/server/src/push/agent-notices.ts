import { and, desc, eq, isNotNull, max } from "drizzle-orm";
import { writersIn } from "../chat/access.ts";
import { isMuted } from "../chat/unread.ts";
import type { Database } from "../db/database.ts";
import {
  agent,
  channel,
  member,
  message,
  thread,
  toolCall,
} from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import type { Job } from "../runs/execute.ts";
import { goalSender } from "./goal-notice.ts";
import type { PushNotice } from "./pusher.ts";

type Pusher = { notifyUser(userId: string, notice: PushNotice): Promise<void> };

/** Where the thread is, and the human of a private conversation. */
function placeOf(db: Database, threadId: string) {
  return db
    .select({
      channelId: channel.id,
      workspaceId: channel.workspaceId,
      kind: channel.kind,
      dmMember: channel.dmMemberId,
      createdBy: thread.createdByMemberId,
      hidden: thread.hidden,
      workflowRunId: thread.workflowRunId,
    })
    .from(thread)
    .innerJoin(channel, eq(channel.id, thread.channelId))
    .where(eq(thread.id, threadId))
    .get();
}

function userOf(db: Database, memberId: string | null): string | undefined {
  if (!memberId) return undefined;
  return (
    db
      .select({ userId: member.userId })
      .from(member)
      .where(eq(member.id, memberId))
      .get()?.userId ?? undefined
  );
}

/**
 * The call a turn waits on, when it is one alone: two at once cannot be
 * answered by a button without saying which, so the app opens instead.
 */
function pendingCall(db: Database, runId: string) {
  const rows = db
    .select({ id: toolCall.id, summary: toolCall.summary })
    .from(toolCall)
    .where(
      and(
        eq(toolCall.runId, runId),
        eq(toolCall.status, "pending"),
        eq(toolCall.verdict, "ask"),
      ),
    )
    .limit(2)
    .all();
  return rows.length === 1 ? rows[0] : undefined;
}

/** The two buttons of an approval notification, in the workspace's language. */
function approvalOf(
  toolCallId: string,
  locale: ReturnType<typeof workspaceLocale>,
) {
  return {
    toolCallId,
    allow: translate(locale, "runs:push.allow"),
    deny: translate(locale, "runs:push.deny"),
  };
}

/** A conversation the human silenced sends them nothing (D-130). */
function silenced(
  db: Database,
  channelId: string,
  workspaceId: string,
  userId: string,
): boolean {
  const me = db
    .select({ id: member.id })
    .from(member)
    .where(and(eq(member.workspaceId, workspaceId), eq(member.userId, userId)))
    .get();
  return me !== undefined && isMuted(db, channelId, me.id);
}

/**
 * The human who last wrote in the thread, the one an approval concerns, among
 * those who may still write there.
 */
function lastHuman(db: Database, threadId: string): string | undefined {
  // Humans only, newest first, each once: agents' messages never hide them.
  const humans = db
    .select({
      userId: member.userId,
      memberId: member.id,
      latest: max(message.createdAt),
    })
    .from(message)
    .innerJoin(member, eq(member.id, message.authorMemberId))
    .where(and(eq(message.threadId, threadId), isNotNull(member.userId)))
    .groupBy(member.id)
    .orderBy(desc(max(message.createdAt)))
    .all();
  const writers = writersIn(
    db,
    threadId,
    humans.map((row) => row.memberId),
  );
  return (
    humans.find((row) => writers.includes(row.memberId))?.userId ?? undefined
  );
}

function handleOf(db: Database, memberId: string): string {
  return (
    db
      .select({ handle: agent.handle })
      .from(member)
      .innerJoin(agent, eq(agent.id, member.agentId))
      .where(eq(member.id, memberId))
      .get()?.handle ?? ""
  );
}

function lastText(
  db: Database,
  threadId: string,
  authorMemberId: string,
): string {
  const row = db
    .select({ body: message.bodyMd })
    .from(message)
    .where(
      and(
        eq(message.threadId, threadId),
        eq(message.authorMemberId, authorMemberId),
      ),
    )
    .orderBy(desc(message.createdAt), desc(message.id))
    .get();
  const text = (row?.body ?? "").replace(/\s+/g, " ").trim();
  return text.length > 140 ? `${text.slice(0, 139)}…` : text;
}

/**
 * Which notification an agent's words deserve (Teo: private messages and
 * approval requests). Hidden threads stay silent: what matters there is
 * posted again where a human reads it.
 */
export function createAgentNotices(deps: { db: Database; pusher: Pusher }) {
  const { db, pusher } = deps;
  const { goal, goalAsks } = goalSender(db, pusher);
  function send(
    userId: string | undefined,
    threadId: string,
    notice: Omit<PushNotice, "url">,
  ) {
    const place = placeOf(db, threadId);
    if (!userId || !place) return;
    if (silenced(db, place.channelId, place.workspaceId, userId)) return;
    const url = `/w/${place.workspaceId}/t/${threadId}`;
    void pusher.notifyUser(userId, { ...notice, url });
  }
  /** A message an agent posted on its own, or as the end of its turn. */
  function spoke(threadId: string, agentMemberId: string): void {
    const place = placeOf(db, threadId);
    if (place?.kind !== "dm" || place.hidden || place.workflowRunId) return;
    const locale = workspaceLocale(db, place.workspaceId);
    send(userOf(db, place.dmMember), threadId, {
      title: translate(locale, "runs:push.message", {
        handle: handleOf(db, agentMemberId),
      }),
      body: lastText(db, threadId, agentMemberId),
      tag: threadId,
    });
  }
  /**
   * The guard blocked a login (D-096): told to the human who asked, or to the
   * one whose workflow or agent was working alone.
   */
  function guardBlocked(job: Job, reason: string): void {
    const place = placeOf(db, job.threadId);
    if (!place) return;
    const alone = place.hidden || place.workflowRunId !== null;
    const userId = alone
      ? userOf(db, place.createdBy)
      : lastHuman(db, job.threadId);
    if (!userId) return;
    const locale = workspaceLocale(db, job.workspaceId);
    const url = place.workflowRunId
      ? `/w/${place.workspaceId}/workflows`
      : `/w/${place.workspaceId}/t/${job.threadId}`;
    void pusher.notifyUser(userId, {
      title: translate(locale, "runs:push.guardBlocked", {
        handle: handleOf(db, job.agentMemberId),
      }),
      body: reason,
      url,
      tag: `guard-${job.runId}`,
    });
  }
  return {
    spoke,
    guardBlocked,
    goal,
    onTurn(job: Job, status: "done" | "waiting"): void {
      if (status === "done") {
        spoke(job.threadId, job.agentMemberId);
        return;
      }
      if (goalAsks(job)) return;
      const place = placeOf(db, job.threadId);
      if (!place || place.hidden || place.workflowRunId) return;
      const locale = workspaceLocale(db, job.workspaceId);
      const call = pendingCall(db, job.runId);
      send(lastHuman(db, job.threadId), job.threadId, {
        title: translate(locale, "runs:push.waiting", {
          handle: handleOf(db, job.agentMemberId),
        }),
        body: call?.summary ?? lastText(db, job.threadId, job.agentMemberId),
        tag: `wait-${job.runId}`,
        ...(call && { approval: approvalOf(call.id, locale) }),
      });
    },
  };
}
