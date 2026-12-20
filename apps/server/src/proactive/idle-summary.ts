import { readFileSync } from "node:fs";
import { type IdleDigest, idleSummarySchema } from "@felis/shared";
import { and, asc, eq, isNull } from "drizzle-orm";
import type { Logger } from "pino";
import { parseAgentFile } from "../agents/agent-file.ts";
import { roomAnswerer } from "../chat/room-members.ts";
import { formatTranscript } from "../chat/summarize.ts";
import { agent, member, message, thread } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { askWithoutTools, type ToollessDeps } from "../runs/toolless.ts";
import {
  busyThreads,
  candidateThreads,
  latestVisibleMessage,
} from "./idle-review-queries.ts";
import { onlyPhaticUpdates } from "./phatic.ts";

const defaultThreadIdleMs = 3 * 60_000;
const defaultMaxPerTick = 3;
const maxFailuresPerMessage = 3;
const baseBackoffMs = 2 * 60_000;

export type IdleSummaryDeps = ToollessDeps & {
  logger: Pick<Logger, "warn" | "error">;
};

export type IdleSummaryOptions = {
  now?: Date;
  threadIdleMs?: number;
  maxPerTick?: number;
  failures?: Map<string, FailureEntry>;
};

export type FailureEntry = {
  messageId: string;
  count: number;
  retryAfterMs: number;
};

/** Reads the agent's configured idleReview mode; defaults to "active". */
export function agentIdleReviewMode(
  db: IdleSummaryDeps["db"],
  agentMemberId: string,
  logger?: Pick<Logger, "warn" | "error">,
): "active" | "discreet" | "off" {
  const row = db
    .select({ filePath: agent.filePath })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(and(eq(member.id, agentMemberId), isNull(agent.retiredAt)))
    .get();
  if (!row) return "off";
  try {
    const { header } = parseAgentFile(readFileSync(row.filePath, "utf8"));
    return header.idleReview ?? "active";
  } catch (err) {
    logger?.warn(
      { err, agentMemberId },
      "idle review disabled: agent file unreadable",
    );
    return "off";
  }
}

function threadMessages(db: IdleSummaryDeps["db"], threadId: string) {
  return db
    .select({
      id: message.id,
      bodyMd: message.bodyMd,
      card: message.card,
      userId: member.userId,
    })
    .from(message)
    .innerJoin(member, eq(member.id, message.authorMemberId))
    .where(and(eq(message.threadId, threadId), eq(message.hidden, false)))
    .orderBy(asc(message.id))
    .all()
    .filter((row) => row.bodyMd.trim() !== "");
}

function hasNewHumanMessage(
  msgs: readonly { id: string; userId: string | null }[],
  summarizedMessageId: string | null,
): boolean {
  if (summarizedMessageId === null) return true;
  const idx = msgs.findIndex((m) => m.id === summarizedMessageId);
  const newer = idx === -1 ? msgs : msgs.slice(idx + 1);
  return newer.some((m) => m.userId !== null);
}

function recordFailure(
  failures: Map<string, FailureEntry>,
  threadId: string,
  messageId: string,
  nowMs: number,
): boolean {
  const prev = failures.get(threadId);
  const count = prev && prev.messageId === messageId ? prev.count + 1 : 1;
  const retryAfterMs = nowMs + baseBackoffMs * 2 ** (count - 1);
  failures.set(threadId, { messageId, count, retryAfterMs });
  return count >= maxFailuresPerMessage;
}

async function summarizeOne(
  deps: IdleSummaryDeps,
  input: {
    workspaceId: string;
    threadId: string;
    isMain: boolean;
    titled: boolean;
    currentTitle: string;
    hasManualSummary: boolean;
    agentMemberId: string;
    lastMessageId: string;
    now: Date;
  },
): Promise<void> {
  const transcript = formatTranscript(
    deps.db,
    input.workspaceId,
    input.threadId,
  );
  if (!transcript) return;
  const locale = workspaceLocale(deps.db, input.workspaceId);
  const answer = idleSummarySchema.parse(
    await askWithoutTools(deps, {
      workspaceId: input.workspaceId,
      agentMemberId: input.agentMemberId,
      instructions: translate(locale, "runs:model.idleReview.summarize"),
      message: transcript,
      schema: idleSummarySchema,
      locale,
      signal: AbortSignal.timeout(90_000),
    }),
  );
  const title = answer.title.trim().slice(0, 60) || input.currentTitle;
  const summary = answer.summary.trim().slice(0, 2000);
  const digest: IdleDigest = {
    done: answer.done
      .map((i) => i.trim().slice(0, 200))
      .filter(Boolean)
      .slice(0, 6),
    open: answer.open
      .map((i) => i.trim().slice(0, 200))
      .filter(Boolean)
      .slice(0, 6),
    canContinueAlone: answer.canContinueAlone,
  };
  deps.db
    .update(thread)
    .set({
      ...(!input.hasManualSummary && { summary }),
      summaryJson: digest,
      summarizedMessageId: input.lastMessageId,
      summarizedAt: input.now,
      ...(!input.isMain && !input.titled && { title, titled: true }),
    })
    .where(eq(thread.id, input.threadId))
    .run();
}

async function processThread(
  deps: IdleSummaryDeps,
  place: ReturnType<typeof candidateThreads>[number],
  agentMemberId: string,
  state: {
    now: Date;
    threadIdleMs: number;
    failures: Map<string, FailureEntry>;
  },
): Promise<boolean> {
  const latest = latestVisibleMessage(deps.db, place.thread.id);
  if (!latest || place.thread.summarizedMessageId === latest.id) return false;
  if (state.now.getTime() - latest.createdAt.getTime() < state.threadIdleMs) {
    return false;
  }
  const failed = state.failures.get(place.thread.id);
  if (
    failed &&
    failed.messageId === latest.id &&
    state.now.getTime() < failed.retryAfterMs
  ) {
    return false;
  }
  const msgs = threadMessages(deps.db, place.thread.id);
  const last = msgs.at(-1);
  if (!last || place.thread.summarizedMessageId === last.id) return false;
  const lite = msgs.map((m) => ({
    id: m.id,
    bodyMd: m.bodyMd,
    card: m.card,
    isHuman: m.userId !== null,
  }));
  if (
    !hasNewHumanMessage(msgs, place.thread.summarizedMessageId) ||
    onlyPhaticUpdates(lite, place.thread.summarizedMessageId)
  ) {
    deps.db
      .update(thread)
      .set({ summarizedMessageId: last.id })
      .where(eq(thread.id, place.thread.id))
      .run();
    return false;
  }
  try {
    await summarizeOne(deps, {
      workspaceId: place.channel.workspaceId,
      threadId: place.thread.id,
      isMain: place.thread.isMain,
      titled: place.thread.titled,
      currentTitle: place.thread.title,
      hasManualSummary:
        place.thread.summary !== null && place.thread.summaryJson === null,
      agentMemberId,
      lastMessageId: last.id,
      now: state.now,
    });
    state.failures.delete(place.thread.id);
    return true;
  } catch (err) {
    const giveUp = recordFailure(
      state.failures,
      place.thread.id,
      last.id,
      state.now.getTime(),
    );
    deps.logger.warn(
      { err, threadId: place.thread.id, giveUp },
      "idle thread summary failed",
    );
    if (giveUp) {
      deps.db
        .update(thread)
        .set({ summarizedMessageId: last.id })
        .where(eq(thread.id, place.thread.id))
        .run();
    }
    return false;
  }
}

/**
 * Updates structured digests for threads that have gone quiet.
 * Skips pure phatic acknowledgements and agent-only follow-ups (0 tokens).
 */
export async function summarizeIdleThreads(
  deps: IdleSummaryDeps,
  options: IdleSummaryOptions = {},
): Promise<number> {
  const now = options.now ?? new Date();
  const threadIdleMs = options.threadIdleMs ?? defaultThreadIdleMs;
  const maxPerTick = options.maxPerTick ?? defaultMaxPerTick;
  const failures = options.failures ?? new Map<string, FailureEntry>();
  const busy = busyThreads(deps.db);
  const modeCache = new Map<string, "active" | "discreet" | "off">();
  let summarized = 0;

  for (const place of candidateThreads(deps.db)) {
    if (summarized >= maxPerTick) break;
    if (busy.has(place.thread.id)) continue;
    const agentMemberId = roomAnswerer(deps.db, place.channel);
    if (!agentMemberId) continue;
    const mode =
      modeCache.get(agentMemberId) ??
      agentIdleReviewMode(deps.db, agentMemberId, deps.logger);
    modeCache.set(agentMemberId, mode);
    if (mode === "off") continue;
    if (
      await processThread(deps, place, agentMemberId, {
        now,
        threadIdleMs,
        failures,
      })
    ) {
      summarized += 1;
    }
  }
  return summarized;
}
