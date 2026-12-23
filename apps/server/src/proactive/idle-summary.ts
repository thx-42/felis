import { readFileSync } from "node:fs";
import {
  type AgentHeader,
  type IdleDigest,
  idleSummarySchema,
} from "@felis/shared";
import { and, asc, eq, isNull } from "drizzle-orm";
import type { Logger } from "pino";
import { parseAgentFile } from "../agents/agent-file.ts";
import { inChannel } from "../chat/access.ts";
import { roomAnswerer } from "../chat/room-members.ts";
import { agent, member, message, thread } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { memberHandles } from "../runs/member-handles.ts";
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
const transcriptMax = 40_000;
/** Older conversations are never digested: no paid backlog after an upgrade. */
const maxQuietMs = 24 * 60 * 60_000;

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

/** The agent's file as it is now; undefined once retired or unreadable. */
export function idleHeader(
  db: IdleSummaryDeps["db"],
  agentMemberId: string,
  logger?: Pick<Logger, "warn" | "error">,
): AgentHeader | undefined {
  const row = db
    .select({ filePath: agent.filePath })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(and(eq(member.id, agentMemberId), isNull(agent.retiredAt)))
    .get();
  if (!row) return undefined;
  try {
    return parseAgentFile(readFileSync(row.filePath, "utf8")).header;
  } catch (err) {
    logger?.warn(
      { err, agentMemberId },
      "idle review disabled: agent file unreadable",
    );
    return undefined;
  }
}

/** Reads the agent's configured idleReview mode; defaults to "discreet". */
export function agentIdleReviewMode(
  db: IdleSummaryDeps["db"],
  agentMemberId: string,
  logger?: Pick<Logger, "warn" | "error">,
): "active" | "discreet" | "off" {
  const header = idleHeader(db, agentMemberId, logger);
  return header ? (header.idleReview ?? "discreet") : "off";
}

function threadMessages(db: IdleSummaryDeps["db"], threadId: string) {
  return db
    .select({
      id: message.id,
      authorMemberId: message.authorMemberId,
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

type ThreadMessage = ReturnType<typeof threadMessages>[number];

/** The end of the conversation, as the model reads it. */
function transcriptOf(
  db: IdleSummaryDeps["db"],
  workspaceId: string,
  msgs: readonly ThreadMessage[],
): string {
  const handles = memberHandles(db, workspaceId);
  return msgs
    .map(
      (m) =>
        `@${handles.get(m.authorMemberId)?.handle ?? "unknown"}: ${m.bodyMd}`,
    )
    .join("\n\n")
    .slice(-transcriptMax);
}

function hasNewHumanMessage(
  msgs: readonly { id: string; userId: string | null }[],
  digestedMessageId: string | null,
): boolean {
  if (digestedMessageId === null) return true;
  const idx = msgs.findIndex((m) => m.id === digestedMessageId);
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

const clip = (items: string[]) =>
  items
    .map((item) => item.trim().slice(0, 200))
    .filter(Boolean)
    .slice(0, 6);

/** Asks the agent for a digest; never touches the session summary (D-215). */
async function summarizeOne(
  deps: IdleSummaryDeps,
  place: ReturnType<typeof candidateThreads>[number],
  input: { agentMemberId: string; msgs: readonly ThreadMessage[]; now: Date },
): Promise<void> {
  const { workspaceId } = place.channel;
  const locale = workspaceLocale(deps.db, workspaceId);
  const answer = idleSummarySchema.parse(
    await askWithoutTools(deps, {
      workspaceId,
      agentMemberId: input.agentMemberId,
      instructions: translate(locale, "runs:model.idleReview.summarize"),
      message: transcriptOf(deps.db, workspaceId, input.msgs),
      schema: idleSummarySchema,
      small: true,
      locale,
      signal: AbortSignal.timeout(90_000),
    }),
  );
  const title = answer.title.trim().slice(0, 60);
  const digest: IdleDigest = {
    summary: answer.summary.trim().slice(0, 2000),
    done: clip(answer.done),
    open: clip(answer.open),
    canContinueAlone: answer.canContinueAlone,
  };
  const t = place.thread;
  deps.db
    .update(thread)
    .set({
      digest,
      digestedMessageId: input.msgs.at(-1)?.id ?? null,
      digestedAt: input.now,
      ...(!t.isMain && !t.titled && title && { title, titled: true }),
    })
    .where(eq(thread.id, t.id))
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
  if (!latest || place.thread.digestedMessageId === latest.id) return false;
  const quietMs = state.now.getTime() - latest.createdAt.getTime();
  if (quietMs < state.threadIdleMs || quietMs > maxQuietMs) return false;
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
  if (!last || place.thread.digestedMessageId === last.id) return false;
  const lite = msgs.map((m) => ({
    id: m.id,
    bodyMd: m.bodyMd,
    card: m.card,
    isHuman: m.userId !== null,
  }));
  if (
    !hasNewHumanMessage(msgs, place.thread.digestedMessageId) ||
    onlyPhaticUpdates(lite, place.thread.digestedMessageId)
  ) {
    deps.db
      .update(thread)
      .set({ digestedMessageId: last.id })
      .where(eq(thread.id, place.thread.id))
      .run();
    return false;
  }
  try {
    await summarizeOne(deps, place, { agentMemberId, msgs, now: state.now });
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
        .set({ digestedMessageId: last.id })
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
    if (!inChannel(deps.db, place.channel, agentMemberId)) continue;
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
