import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { idleReviewState, member, message, run, thread } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { hiddenAsk } from "./hidden-ask.ts";
import { agentThreads } from "./idle-review-queries.ts";
import { resumeThreadInput } from "./session-tool-specs.ts";
import type { SessionToolWhere } from "./session-tools.ts";

/** A session tool call made from a review thread, for its human. */
export type SessionWhere = SessionToolWhere & { reviewer: string };

const resumeCooldownMs = 60 * 60_000;
const maxResumesPerDay = 3;
const dailyResumes = new Map<string, { day: string; count: number }>();

/** The human a hidden review or heartbeat thread works for, if it is one. */
export function reviewerOf(
  db: Database,
  threadId: string | undefined,
): string | undefined {
  if (!threadId) return undefined;
  const row = db
    .select({
      hidden: thread.hidden,
      forGoal: thread.forGoal,
      workflowRunId: thread.workflowRunId,
      createdBy: thread.createdByMemberId,
    })
    .from(thread)
    .where(eq(thread.id, threadId))
    .get();
  const review =
    row?.hidden === true && !row.forGoal && row.workflowRunId === null;
  return review ? row.createdBy : undefined;
}

export function isReviewThread(db: Database, threadId: string | undefined) {
  return reviewerOf(db, threadId) !== undefined;
}

/** A thread both the agent and the review's human may read (D-294). */
export function readablePlace(where: SessionWhere, threadId: string) {
  return agentThreads(
    where.db,
    where.workspaceId,
    [where.agentMemberId, where.reviewer],
    eq(thread.id, threadId),
  )[0];
}

function canResumeNow(
  db: Database,
  agentMemberId: string,
  threadId: string,
  now: Date,
): boolean {
  const state = db
    .select()
    .from(idleReviewState)
    .where(eq(idleReviewState.agentMemberId, agentMemberId))
    .get();
  if (
    state?.lastResumedThreadId === threadId &&
    state.lastResumedAt &&
    now.getTime() - state.lastResumedAt.getTime() < resumeCooldownMs
  ) {
    return false;
  }
  const day = now.toISOString().slice(0, 10);
  const entry = dailyResumes.get(threadId);
  return !(entry && entry.day === day && entry.count >= maxResumesPerDay);
}

function recordResume(
  db: Database,
  workspaceId: string,
  agentMemberId: string,
  threadId: string,
  now: Date,
): void {
  const day = now.toISOString().slice(0, 10);
  const prev = dailyResumes.get(threadId);
  dailyResumes.set(threadId, {
    day,
    count: prev && prev.day === day ? prev.count + 1 : 1,
  });
  db.insert(idleReviewState)
    .values({
      agentMemberId,
      workspaceId,
      lastReviewedAt: now,
      lastResumedThreadId: threadId,
      lastResumedAt: now,
    })
    .onConflictDoUpdate({
      target: idleReviewState.agentMemberId,
      set: { lastResumedThreadId: threadId, lastResumedAt: now },
    })
    .run();
}

function humanAuthorIn(where: SessionWhere, threadId: string): string {
  const human = where.db
    .select({ memberId: member.id })
    .from(message)
    .innerJoin(member, eq(member.id, message.authorMemberId))
    .where(
      and(
        eq(message.threadId, threadId),
        eq(message.hidden, false),
        isNotNull(member.userId),
      ),
    )
    .orderBy(desc(message.id))
    .limit(1)
    .get();
  // Never someone the thread does not involve: the review's human reads it.
  return human?.memberId ?? where.reviewer;
}

export function resumeOne(where: SessionWhere, raw: unknown) {
  const locale = workspaceLocale(where.db, where.workspaceId);
  const parsed = resumeThreadInput.safeParse(raw);
  if (!parsed.success) {
    return {
      text: translate(locale, "runs:model.invalidToolInput"),
      failed: true,
    };
  }
  const place = readablePlace(where, parsed.data.threadId);
  if (!place || !where.resumeThread) {
    return {
      text: translate(locale, "runs:model.refusedByRule"),
      failed: true,
    };
  }
  const now = where.now ?? new Date();
  if (!canResumeNow(where.db, where.agentMemberId, place.thread.id, now)) {
    return {
      text: translate(locale, "runs:model.refusedByRule"),
      failed: true,
    };
  }
  const active = where.db
    .select({ id: run.id })
    .from(run)
    .where(
      and(
        eq(run.threadId, place.thread.id),
        inArray(run.status, ["running", "waiting"]),
      ),
    )
    .get();
  if (active) {
    return {
      text: translate(locale, "runs:model.idleReview.threadBusy"),
      failed: true,
    };
  }
  hiddenAsk(
    where.db,
    place.thread.id,
    humanAuthorIn(where, place.thread.id),
    translate(locale, "runs:model.idleReview.resumePrompt", {
      note: parsed.data.note,
    }),
  );
  recordResume(
    where.db,
    where.workspaceId,
    where.agentMemberId,
    place.thread.id,
    now,
  );
  where.resumeThread(place.thread.id, where.agentMemberId);
  return {
    text: translate(locale, "runs:model.idleReview.resumed", {
      title: place.thread.title,
    }),
    failed: false,
  };
}
