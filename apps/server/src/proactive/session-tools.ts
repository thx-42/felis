import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { readsThread, threadPlace } from "../chat/access.ts";
import type { Database } from "../db/database.ts";
import {
  channel,
  idleReviewState,
  member,
  message,
  run,
  thread,
} from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { authorize } from "../permissions/authorize.ts";
import { planningIn } from "../runs/plan.ts";
import { memberHandles } from "../runs/prompt.ts";
import { hiddenAsk } from "./hidden-ask.ts";
import { agentIdleReviewMode } from "./idle-summary.ts";
import {
  listSessionsInput,
  readThreadInput,
  resumeThreadInput,
  sessionToolNames,
  sessionToolSpecs,
} from "./session-tool-specs.ts";

export { sessionToolNames, sessionToolSpecs };

const maxReadChars = 20_000;

export type SessionToolWhere = {
  db: Database;
  workspaceId: string;
  agentMemberId: string;
  threadId?: string | undefined;
  resumeThread?:
    | ((threadId: string, agentMemberId: string) => void)
    | undefined;
};

type Answer = { text: string; failed: boolean };

function accessibleThreads(
  db: Database,
  workspaceId: string,
  memberId: string,
) {
  return db
    .select({ thread, channel })
    .from(thread)
    .innerJoin(channel, eq(channel.id, thread.channelId))
    .where(
      and(
        eq(channel.workspaceId, workspaceId),
        isNull(channel.projectId),
        isNull(thread.workflowRunId),
        eq(thread.hidden, false),
        eq(thread.forArtifact, false),
        eq(thread.forGoal, false),
        eq(thread.temporary, false),
      ),
    )
    .all()
    .filter((place) => readsThread(db, place, memberId));
}

function listRecent(where: SessionToolWhere, raw: unknown): Answer {
  const locale = workspaceLocale(where.db, where.workspaceId);
  const parsed = listSessionsInput.safeParse(raw ?? {});
  if (!parsed.success) {
    return {
      text: translate(locale, "runs:model.invalidToolInput"),
      failed: true,
    };
  }
  const limit = parsed.data.limit ?? 10;
  const onlyOpen = parsed.data.onlyOpen === true;
  const rows = accessibleThreads(
    where.db,
    where.workspaceId,
    where.agentMemberId,
  )
    .map((place) => {
      const last = where.db
        .select({ at: message.createdAt })
        .from(message)
        .where(
          and(eq(message.threadId, place.thread.id), eq(message.hidden, false)),
        )
        .orderBy(asc(message.id))
        .all()
        .at(-1);
      return { place, lastAt: last?.at ?? place.thread.createdAt };
    })
    .filter(({ place }) => {
      if (!onlyOpen) return true;
      const digest = place.thread.summaryJson;
      return Boolean(
        digest && (digest.open.length > 0 || digest.canContinueAlone),
      );
    })
    .sort((a, b) => b.lastAt.getTime() - a.lastAt.getTime())
    .slice(0, limit);

  if (rows.length === 0) {
    return {
      text: translate(locale, "runs:model.idleReview.noSessions"),
      failed: false,
    };
  }
  const lines = rows.map(({ place, lastAt }) => {
    const digest = place.thread.summaryJson;
    const parts = [
      `[${place.thread.id}] ${place.thread.title} (${lastAt.toISOString()})`,
    ];
    if (place.thread.summary) parts.push(`  summary: ${place.thread.summary}`);
    if (digest?.open.length) parts.push(`  open: ${digest.open.join(" | ")}`);
    if (digest?.canContinueAlone) parts.push("  canContinueAlone: true");
    return parts.join("\n");
  });
  return { text: lines.join("\n\n"), failed: false };
}

function readablePlace(where: SessionToolWhere, threadId: string) {
  const place = threadPlace(where.db, threadId);
  if (
    !place ||
    place.channel.workspaceId !== where.workspaceId ||
    place.thread.hidden ||
    !readsThread(where.db, place, where.agentMemberId)
  ) {
    return undefined;
  }
  return place;
}

function readOne(where: SessionToolWhere, raw: unknown): Answer {
  const locale = workspaceLocale(where.db, where.workspaceId);
  const parsed = readThreadInput.safeParse(raw);
  if (!parsed.success) {
    return {
      text: translate(locale, "runs:model.invalidToolInput"),
      failed: true,
    };
  }
  const place = readablePlace(where, parsed.data.threadId);
  if (!place)
    return {
      text: translate(locale, "runs:model.refusedByRule"),
      failed: true,
    };
  const handles = memberHandles(where.db, where.workspaceId);
  const msgs = where.db
    .select({ authorMemberId: message.authorMemberId, bodyMd: message.bodyMd })
    .from(message)
    .where(
      and(eq(message.threadId, place.thread.id), eq(message.hidden, false)),
    )
    .orderBy(asc(message.id))
    .all()
    .filter((row) => row.bodyMd.trim() !== "")
    .slice(-(parsed.data.limit ?? 20));
  if (msgs.length === 0) {
    return {
      text: translate(locale, "runs:model.idleReview.emptyThread"),
      failed: false,
    };
  }
  const text = msgs
    .map(
      (m) =>
        `@${handles.get(m.authorMemberId)?.handle ?? "unknown"}: ${m.bodyMd}`,
    )
    .join("\n\n")
    .slice(-maxReadChars);
  return { text, failed: false };
}

function recordResume(
  db: Database,
  workspaceId: string,
  agentMemberId: string,
  threadId: string,
): void {
  const now = new Date();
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

function resumeOne(where: SessionToolWhere, raw: unknown): Answer {
  const locale = workspaceLocale(where.db, where.workspaceId);
  const parsed = resumeThreadInput.safeParse(raw);
  if (!parsed.success) {
    return {
      text: translate(locale, "runs:model.invalidToolInput"),
      failed: true,
    };
  }
  const place = readablePlace(where, parsed.data.threadId);
  if (
    !place ||
    agentIdleReviewMode(where.db, where.agentMemberId) !== "active"
  ) {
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
  const lastHuman = where.db
    .select({ memberId: member.id })
    .from(message)
    .innerJoin(member, eq(member.id, message.authorMemberId))
    .where(
      and(eq(message.threadId, place.thread.id), eq(message.hidden, false)),
    )
    .orderBy(asc(message.id))
    .all()
    .findLast((row) => row.memberId !== where.agentMemberId);
  hiddenAsk(
    where.db,
    place.thread.id,
    lastHuman?.memberId ?? where.agentMemberId,
    translate(locale, "runs:model.idleReview.resumePrompt", {
      note: parsed.data.note,
    }),
  );
  recordResume(
    where.db,
    where.workspaceId,
    where.agentMemberId,
    place.thread.id,
  );
  where.resumeThread?.(place.thread.id, where.agentMemberId);
  return {
    text: translate(locale, "runs:model.idleReview.resumed", {
      title: place.thread.title,
    }),
    failed: false,
  };
}

/** Dispatches session inspection and idle-continuation tools through authorize(). */
export function sessionTool(
  where: SessionToolWhere,
  name: string,
  raw: unknown,
): Answer {
  const action = name === "resume_thread" ? "session.resume" : "session.read";
  const verdict = authorize({
    actorMemberId: where.agentMemberId,
    targetMemberId: where.agentMemberId,
    action,
    planning: planningIn(where.db, where.threadId),
  });
  if (verdict !== "allow") {
    const locale = workspaceLocale(where.db, where.workspaceId);
    return {
      text: translate(locale, "runs:model.refusedByRule"),
      failed: true,
    };
  }
  if (name === "list_recent_sessions") return listRecent(where, raw);
  if (name === "read_thread") return readOne(where, raw);
  return resumeOne(where, raw);
}
