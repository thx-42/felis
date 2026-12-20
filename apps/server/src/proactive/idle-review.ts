import { and, asc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import type { Logger } from "pino";
import { readsThread } from "../chat/access.ts";
import type { Database } from "../db/database.ts";
import {
  agent,
  channel,
  idleReviewState,
  member,
  message,
  run,
  thread,
} from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import type { ToollessDeps } from "../runs/toolless.ts";
import { hiddenAsk } from "./hidden-ask.ts";
import { hiddenThread } from "./hidden-thread.ts";
import { agentIdleReviewMode, summarizeIdleThreads } from "./idle-summary.ts";
import { nothing } from "./nodes/agent-node.ts";

const defaultEveryMs = 30_000;
const defaultThreadIdleMs = 3 * 60_000;
const defaultAgentIdleMs = 10 * 60_000;

export type IdleReviewDeps = ToollessDeps & {
  logger: Pick<Logger, "warn" | "error">;
  runs: {
    work(threadId: string, agentMemberId: string): Promise<string>;
  };
  notify(workspaceId: string): void;
  held?: () => boolean;
  everyMs?: number;
  threadIdleMs?: number;
  agentIdleMs?: number;
};

type AgentEntry = {
  memberId: string;
  agentId: string;
  workspaceId: string;
  ownerUserId: string | null;
};

function activeAgents(db: Database): AgentEntry[] {
  return db
    .select({
      memberId: member.id,
      agentId: agent.id,
      workspaceId: member.workspaceId,
      ownerUserId: agent.ownerUserId,
    })
    .from(member)
    .innerJoin(
      agent,
      and(
        eq(agent.id, member.agentId),
        eq(agent.workspaceId, member.workspaceId),
      ),
    )
    .where(isNull(agent.retiredAt))
    .all();
}

function humanFor(
  db: Database,
  workspaceId: string,
  ownerUserId: string | null,
) {
  return db
    .select({ id: member.id, userId: member.userId })
    .from(member)
    .where(and(eq(member.workspaceId, workspaceId), isNotNull(member.userId)))
    .orderBy(asc(member.id))
    .all()
    .find((row) => ownerUserId === null || row.userId === ownerUserId);
}

function isAgentBusy(db: Database, memberId: string): boolean {
  return (
    db
      .select({ id: run.id })
      .from(run)
      .where(
        and(
          eq(run.agentMemberId, memberId),
          inArray(run.status, ["running", "waiting"]),
        ),
      )
      .get() !== undefined
  );
}

function agentThreads(db: Database, workspaceId: string, memberId: string) {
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

function latestActivityAt(db: Database, threadIds: string[]): Date | null {
  if (threadIds.length === 0) return null;
  let latest: Date | null = null;
  for (const id of threadIds) {
    const last = db
      .select({ at: message.createdAt })
      .from(message)
      .where(and(eq(message.threadId, id), eq(message.hidden, false)))
      .orderBy(asc(message.id))
      .all()
      .at(-1);
    if (last && (!latest || last.at.getTime() > latest.getTime())) {
      latest = last.at;
    }
  }
  return latest;
}

function formatDigestList(places: ReturnType<typeof agentThreads>): string {
  return places
    .map(({ thread: t }) => {
      const digest = t.summaryJson;
      const lines = [`- [${t.id}] ${t.title}`];
      if (t.summary) lines.push(`  Summary: ${t.summary}`);
      if (digest?.done.length) lines.push(`  Done: ${digest.done.join("; ")}`);
      if (digest?.open.length) lines.push(`  Open: ${digest.open.join("; ")}`);
      if (digest?.canContinueAlone) lines.push("  Can continue alone: yes");
      return lines.join("\n");
    })
    .join("\n");
}

function markReviewed(
  db: Database,
  workspaceId: string,
  agentMemberId: string,
  now: Date,
): void {
  db.insert(idleReviewState)
    .values({ agentMemberId, workspaceId, lastReviewedAt: now })
    .onConflictDoUpdate({
      target: idleReviewState.agentMemberId,
      set: { lastReviewedAt: now },
    })
    .run();
}

async function reviewAgent(
  deps: IdleReviewDeps,
  entry: AgentEntry,
  now: Date,
  reviewingAgents: Set<string>,
): Promise<void> {
  const mode = agentIdleReviewMode(deps.db, entry.memberId);
  if (mode === "off") return;
  if (reviewingAgents.has(entry.memberId)) return;
  if (isAgentBusy(deps.db, entry.memberId)) return;

  const places = agentThreads(deps.db, entry.workspaceId, entry.memberId);
  const lastAt = latestActivityAt(
    deps.db,
    places.map((p) => p.thread.id),
  );
  const agentIdleMs = deps.agentIdleMs ?? defaultAgentIdleMs;
  if (!lastAt || now.getTime() - lastAt.getTime() < agentIdleMs) return;

  const state = deps.db
    .select()
    .from(idleReviewState)
    .where(eq(idleReviewState.agentMemberId, entry.memberId))
    .get();
  const since = state?.lastReviewedAt?.getTime() ?? 0;
  const openUpdated = places.filter(({ thread: t }) => {
    if (!t.summarizedAt || t.summarizedAt.getTime() <= since) return false;
    const digest = t.summaryJson;
    return Boolean(
      digest && (digest.open.length > 0 || digest.canContinueAlone),
    );
  });
  if (openUpdated.length === 0) return;

  const human = humanFor(deps.db, entry.workspaceId, entry.ownerUserId);
  if (!human?.userId) return;

  // Record before running so an error never loops.
  markReviewed(deps.db, entry.workspaceId, entry.memberId, now);
  reviewingAgents.add(entry.memberId);
  deps.notify(entry.workspaceId);
  try {
    const locale = workspaceLocale(deps.db, entry.workspaceId);
    const work = hiddenThread(deps.db, {
      userId: human.userId,
      humanMemberId: human.id,
      agentId: entry.agentId,
      locale,
    });
    const promptKey =
      mode === "active"
        ? "runs:model.idleReview.askActive"
        : "runs:model.idleReview.askDiscreet";
    hiddenAsk(
      deps.db,
      work.id,
      human.id,
      translate(locale, promptKey, {
        nothing,
        digests: formatDigestList(openUpdated),
      }),
    );
    await deps.runs.work(work.id, entry.memberId);
  } catch (err) {
    deps.logger.error(
      { err, agentMemberId: entry.memberId },
      "idle review pass failed",
    );
  } finally {
    reviewingAgents.delete(entry.memberId);
    deps.notify(entry.workspaceId);
  }
}

/** Watches quiet threads, summarizes them, and triggers idle review passes. */
export function createIdleReviewer(deps: IdleReviewDeps) {
  const reviewingAgents = new Set<string>();
  let running = false;
  let timer: ReturnType<typeof setInterval> | undefined;

  const tick = async (now = new Date()): Promise<void> => {
    if (running || deps.held?.()) return;
    running = true;
    try {
      await summarizeIdleThreads(deps, {
        now,
        threadIdleMs: deps.threadIdleMs ?? defaultThreadIdleMs,
      });
      for (const entry of activeAgents(deps.db)) {
        await reviewAgent(deps, entry, now, reviewingAgents);
      }
    } finally {
      running = false;
    }
  };

  const start = (): void => {
    if (timer !== undefined) return;
    timer = setInterval(() => {
      void tick().catch((err: unknown) => {
        deps.logger.warn({ err }, "idle review tick failed");
      });
    }, deps.everyMs ?? defaultEveryMs);
    timer.unref();
  };

  const stop = (): void => {
    if (timer === undefined) return;
    clearInterval(timer);
    timer = undefined;
  };

  return {
    tick,
    start,
    stop,
    reviewing: (): ReadonlySet<string> => reviewingAgents,
  };
}
