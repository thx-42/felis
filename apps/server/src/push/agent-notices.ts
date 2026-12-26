import { and, desc, eq, isNotNull, isNull, max } from "drizzle-orm";
import { writersIn } from "../chat/access.ts";
import { isGatewayThread, isMuted } from "../chat/unread.ts";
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
import { accountSender } from "./account-notice.ts";
import { approvalSender } from "./approval-notices.ts";
import { goalSender } from "./goal-notice.ts";
import type { PushNotice } from "./pusher.ts";

type Pusher = { notifyUser(userId: string, notice: PushNotice): Promise<void> };

type NoticeDeps = {
  db: Database;
  pusher: Pusher;
  /** Also sends the notice out through the member's Gateway connection (D-285). */
  onNotice?:
    | ((
        workspaceId: string,
        userId: string,
        notice: { title: string; body: string; url: string },
      ) => void)
    | undefined;
};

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
function pendingCalls(db: Database, runId: string) {
  return db
    .select({ id: toolCall.id, summary: toolCall.summary })
    .from(toolCall)
    .where(
      and(
        eq(toolCall.runId, runId),
        eq(toolCall.status, "pending"),
        eq(toolCall.verdict, "ask"),
        isNull(toolCall.askFrom),
      ),
    )
    .limit(2)
    .all();
}

/** The one ask a notice can carry buttons for, if there is exactly one. */
function pendingCall(db: Database, runId: string) {
  const rows = pendingCalls(db, runId);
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
 * A notice, pushed to the member's devices and out through the Gateway
 * connection they chose, when they chose one.
 */
function send(
  deps: NoticeDeps,
  userId: string | undefined,
  threadId: string,
  notice: Omit<PushNotice, "url">,
): void {
  const place = placeOf(deps.db, threadId);
  if (!userId || !place || isGatewayThread(deps.db, threadId)) return;
  if (silenced(deps.db, place.channelId, place.workspaceId, userId)) return;
  const url = `/w/${place.workspaceId}/t/${threadId}`;
  deps.onNotice?.(place.workspaceId, userId, {
    title: notice.title,
    body: notice.body,
    url,
  });
  void deps.pusher.notifyUser(userId, { ...notice, url });
}

/**
 * Which notification an agent's words deserve (Teo: private messages and
 * approval requests). Hidden threads stay silent: what matters there is
 * posted again where a human reads it.
 */
export function createAgentNotices(deps: NoticeDeps) {
  const { db } = deps;
  const { goal, goalAsks } = goalSender(db, deps.pusher);
  const { roleAsks, approvalClosed } = approvalSender(deps);
  const notify = send.bind(null, deps);
  /** A message an agent posted on its own, or as the end of its turn. */
  function spoke(threadId: string, agentMemberId: string): void {
    const place = placeOf(db, threadId);
    if (place?.kind !== "dm" || place.hidden || place.workflowRunId) return;
    const locale = workspaceLocale(db, place.workspaceId);
    notify(userOf(db, place.dmMember), threadId, {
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
    void deps.pusher.notifyUser(userId, {
      title: translate(locale, "runs:push.guardBlocked", {
        handle: handleOf(db, job.agentMemberId),
      }),
      body: reason,
      url,
      tag: `guard-${job.runId}`,
    });
  }
  return {
    /** Someone needs the owner of a representative at once (D-428). */
    urgent: notify,
    spoke,
    guardBlocked,
    goal,
    account: accountSender(db, deps.pusher),
    approvalClosed,
    onTurn(job: Job, status: "done" | "waiting"): void {
      if (status === "done") {
        spoke(job.threadId, job.agentMemberId);
        return;
      }
      if (goalAsks(job)) return;
      // A role's ask reaches its deciders (D-298); other asks, as before.
      const own = pendingCalls(db, job.runId).length > 0;
      if (roleAsks(job.runId) && !own) return;
      const place = placeOf(db, job.threadId);
      if (!place || place.hidden || place.workflowRunId) return;
      const locale = workspaceLocale(db, job.workspaceId);
      const call = pendingCall(db, job.runId);
      notify(lastHuman(db, job.threadId), job.threadId, {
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
