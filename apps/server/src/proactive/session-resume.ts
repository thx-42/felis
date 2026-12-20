import { and, asc, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { readsThread, threadPlace } from "../chat/access.ts";
import type { Database } from "../db/database.ts";
import { idleReviewState, member, message, run, thread } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { hiddenAsk } from "./hidden-ask.ts";
import { resumeThreadInput } from "./session-tool-specs.ts";
import type { SessionToolWhere } from "./session-tools.ts";

const resumeCooldownMs = 60 * 60_000;
const maxResumesPerDay = 3;
const dailyResumes = new Map<string, { day: string; count: number }>();

export function isReviewThread(
  db: Database,
  threadId: string | undefined,
): boolean {
  if (!threadId) return false;
  const row = db
    .select({
      hidden: thread.hidden,
      forGoal: thread.forGoal,
      workflowRunId: thread.workflowRunId,
    })
    .from(thread)
    .where(eq(thread.id, threadId))
    .get();
  return row?.hidden === true && !row.forGoal && row.workflowRunId === null;
}

export function readablePlace(where: SessionToolWhere, threadId: string) {
  const place = threadPlace(where.db, threadId);
  if (
    !place ||
    place.channel.workspaceId !== where.workspaceId ||
    place.channel.projectId !== null ||
    place.thread.workflowRunId !== null ||
    place.thread.hidden ||
    place.thread.forArtifact ||
    place.thread.forGoal ||
    place.thread.temporary ||
    !readsThread(where.db, place, where.agentMemberId)
  ) {
    return undefined;
  }
  return place;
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

function humanAuthorIn(where: SessionToolWhere, threadId: string): string {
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
  if (human) return human.memberId;
  const fallback = where.db
    .select({ id: member.id })
    .from(member)
    .where(
      and(eq(member.workspaceId, where.workspaceId), isNotNull(member.userId)),
    )
    .orderBy(asc(member.id))
    .limit(1)
    .get();
  return fallback?.id ?? where.agentMemberId;
}

export function resumeOne(where: SessionToolWhere, raw: unknown) {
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
