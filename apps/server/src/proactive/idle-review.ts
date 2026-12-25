import { and, eq, gt, isNotNull } from "drizzle-orm";
import type { Logger } from "pino";
import { idleReviewState, thread } from "../db/schema.ts";
import { workspaceTimezone } from "../db/workspace-timezone.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import type { ToollessDeps } from "../runs/toolless.ts";
import { hiddenAsk } from "./hidden-ask.ts";
import { hiddenThread } from "./hidden-thread.ts";
import { offerActiveMode } from "./idle-offer.ts";
import {
  type AgentEntry,
  activeAgents,
  agentThreads,
  formatDigestList,
  isAgentBusy,
  latestActivityAt,
  markReviewed,
  pickHumanAndThreads,
} from "./idle-review-queries.ts";
import {
  type FailureEntry,
  idleHeader,
  summarizeIdleThreads,
} from "./idle-summary.ts";
import { nothing } from "./nodes/agent-node.ts";
import { mayTakeInitiative } from "./quiet-hours.ts";

const defaultEveryMs = 30_000;
const defaultThreadIdleMs = 3 * 60_000;
const defaultAgentIdleMs = 10 * 60_000;
const defaultResumeCooldownMs = 60 * 60_000;

export type IdleReviewDeps = ToollessDeps & {
  logger: Pick<Logger, "warn" | "error">;
  runs: {
    work(threadId: string, agentMemberId: string): Promise<string>;
  };
  notify(workspaceId: string): void;
  /** Pushes a message the agent wrote to the people of its thread. */
  onPosted?: ((threadId: string, agentMemberId: string) => void) | undefined;
  held?: () => boolean;
  everyMs?: number;
  threadIdleMs?: number;
  agentIdleMs?: number;
  resumeCooldownMs?: number;
};

function dueOpenThreads(deps: IdleReviewDeps, entry: AgentEntry, now: Date) {
  const state = deps.db
    .select()
    .from(idleReviewState)
    .where(eq(idleReviewState.agentMemberId, entry.memberId))
    .get();
  // Cheap first: only threads digested since the last pass, in SQL.
  const since = state?.lastReviewedAt ?? new Date(0);
  const cooldown = deps.resumeCooldownMs ?? defaultResumeCooldownMs;
  const due = agentThreads(
    deps.db,
    entry.workspaceId,
    [entry.memberId],
    and(isNotNull(thread.digest), gt(thread.digestedAt, since)),
  ).filter(({ thread: t }) => {
    const justResumed =
      state?.lastResumedThreadId === t.id &&
      state.lastResumedAt !== null &&
      now.getTime() - state.lastResumedAt.getTime() < cooldown;
    const digest = t.digest;
    return (
      !justResumed &&
      digest !== null &&
      (digest.open.length > 0 || digest.canContinueAlone)
    );
  });
  if (due.length === 0) return [];
  const everyThread = agentThreads(deps.db, entry.workspaceId, [
    entry.memberId,
  ]);
  const lastAt = latestActivityAt(
    deps.db,
    everyThread.map((p) => p.thread.id),
  );
  const idleMs = deps.agentIdleMs ?? defaultAgentIdleMs;
  if (!lastAt || now.getTime() - lastAt.getTime() < idleMs) return [];
  return due;
}

function startAgentReview(
  deps: IdleReviewDeps,
  entry: AgentEntry,
  now: Date,
  reviewingAgents: Set<string>,
  inFlight: Set<Promise<void>>,
): void {
  const header = idleHeader(deps.db, entry.memberId, deps.logger);
  const mode = header ? (header.idleReview ?? "discreet") : "off";
  const timezone = workspaceTimezone(deps.db, entry.workspaceId);
  // What it leaves for later is still due when its hours come.
  if (!header || !mayTakeInitiative(header, timezone, now)) return;
  if (mode === "off" || reviewingAgents.has(entry.memberId)) return;
  if (isAgentBusy(deps.db, entry.memberId)) return;

  const openUpdated = dueOpenThreads(deps, entry, now);
  if (openUpdated.length === 0) return;
  const target = pickHumanAndThreads(deps.db, entry, openUpdated);
  if (!target) return;

  markReviewed(deps.db, entry.workspaceId, entry.memberId, now);
  if (mode === "discreet") {
    const offeredIn = offerActiveMode(deps.db, entry, target.threads, now);
    if (offeredIn) deps.onPosted?.(offeredIn, entry.memberId);
  }
  reviewingAgents.add(entry.memberId);
  deps.notify(entry.workspaceId);

  const locale = workspaceLocale(deps.db, entry.workspaceId);
  const work = hiddenThread(deps.db, {
    userId: target.human.userId,
    humanMemberId: target.human.id,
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
    target.human.id,
    translate(locale, promptKey, {
      nothing,
      digests: formatDigestList(target.threads),
    }),
  );

  // Fire without blocking tick() so a waiting run never stalls other agents.
  const task = deps.runs
    .work(work.id, entry.memberId)
    .then(() => undefined)
    .catch((err: unknown) => {
      deps.logger.error(
        { err, agentMemberId: entry.memberId },
        "idle review pass failed",
      );
    })
    .finally(() => {
      reviewingAgents.delete(entry.memberId);
      deps.notify(entry.workspaceId);
      inFlight.delete(task);
    });
  inFlight.add(task);
}

/** Watches quiet threads, summarizes them, and triggers idle review passes. */
export function createIdleReviewer(deps: IdleReviewDeps) {
  const reviewingAgents = new Set<string>();
  const failures = new Map<string, FailureEntry>();
  const inFlight = new Set<Promise<void>>();
  let running = false;
  let timer: ReturnType<typeof setInterval> | undefined;

  const tick = async (now = new Date()): Promise<void> => {
    if (running || deps.held?.()) return;
    running = true;
    try {
      await summarizeIdleThreads(deps, {
        now,
        threadIdleMs: deps.threadIdleMs ?? defaultThreadIdleMs,
        failures,
      });
      for (const entry of activeAgents(deps.db)) {
        startAgentReview(deps, entry, now, reviewingAgents, inFlight);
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
    idle: async (): Promise<void> => {
      await Promise.all([...inFlight]);
    },
    reviewing: (): ReadonlySet<string> => reviewingAgents,
  };
}
