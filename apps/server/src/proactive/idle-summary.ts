import { readFileSync } from "node:fs";
import { type IdleDigest, idleSummarySchema } from "@felis/shared";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { Logger } from "pino";
import { parseAgentFile } from "../agents/agent-file.ts";
import { roomAnswerer } from "../chat/room-members.ts";
import { agent, channel, member, message, run, thread } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { memberHandles } from "../runs/prompt.ts";
import { askWithoutTools, type ToollessDeps } from "../runs/toolless.ts";
import { onlyPhaticUpdates } from "./phatic.ts";

const readMax = 30_000;
const defaultThreadIdleMs = 3 * 60_000;
const defaultMaxPerTick = 3;

export type IdleSummaryDeps = ToollessDeps & {
  logger: Pick<Logger, "warn" | "error">;
};

export type IdleSummaryOptions = {
  now?: Date;
  threadIdleMs?: number;
  maxPerTick?: number;
};

/** Reads the agent's configured idleReview mode; defaults to "active". */
export function agentIdleReviewMode(
  db: IdleSummaryDeps["db"],
  agentMemberId: string,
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
  } catch {
    return "off";
  }
}

function candidateThreads(db: IdleSummaryDeps["db"]) {
  return db
    .select({ thread, channel })
    .from(thread)
    .innerJoin(channel, eq(channel.id, thread.channelId))
    .where(
      and(
        isNull(channel.projectId),
        isNull(thread.workflowRunId),
        eq(thread.hidden, false),
        eq(thread.forArtifact, false),
        eq(thread.forGoal, false),
        eq(thread.temporary, false),
      ),
    )
    .all();
}

function busyThreads(db: IdleSummaryDeps["db"]): Set<string> {
  const rows = db
    .selectDistinct({ threadId: run.threadId })
    .from(run)
    .where(inArray(run.status, ["running", "waiting"]))
    .all();
  return new Set(rows.map((row) => row.threadId));
}

function threadMessages(db: IdleSummaryDeps["db"], threadId: string) {
  return db
    .select({
      id: message.id,
      bodyMd: message.bodyMd,
      card: message.card,
      authorMemberId: message.authorMemberId,
      createdAt: message.createdAt,
      userId: member.userId,
    })
    .from(message)
    .innerJoin(member, eq(member.id, message.authorMemberId))
    .where(and(eq(message.threadId, threadId), eq(message.hidden, false)))
    .orderBy(asc(message.id))
    .all()
    .filter((row) => row.bodyMd.trim() !== "");
}

async function summarizeOne(
  deps: IdleSummaryDeps,
  input: {
    workspaceId: string;
    threadId: string;
    isMain: boolean;
    titled: boolean;
    currentTitle: string;
    agentMemberId: string;
    lastMessageId: string;
    transcript: string;
    now: Date;
  },
): Promise<void> {
  const locale = workspaceLocale(deps.db, input.workspaceId);
  const answer = idleSummarySchema.parse(
    await askWithoutTools(deps, {
      workspaceId: input.workspaceId,
      agentMemberId: input.agentMemberId,
      instructions: translate(locale, "runs:model.idleReview.summarize"),
      message: input.transcript,
      schema: idleSummarySchema,
      locale,
      signal: AbortSignal.timeout(90_000),
    }),
  );
  const title = answer.title.trim().slice(0, 60) || input.currentTitle;
  const summary = answer.summary.trim().slice(0, 2000);
  const digest: IdleDigest = {
    done: answer.done.map((item) => item.trim().slice(0, 200)).filter(Boolean),
    open: answer.open.map((item) => item.trim().slice(0, 200)).filter(Boolean),
    canContinueAlone: answer.canContinueAlone,
  };
  deps.db
    .update(thread)
    .set({
      summary,
      summaryJson: digest,
      summarizedMessageId: input.lastMessageId,
      summarizedAt: input.now,
      ...(!input.isMain && !input.titled && { title, titled: true }),
    })
    .where(eq(thread.id, input.threadId))
    .run();
}

/**
 * Updates structured digests for threads that have gone quiet.
 * Skips pure phatic acknowledgements without spending tokens.
 */
export async function summarizeIdleThreads(
  deps: IdleSummaryDeps,
  options: IdleSummaryOptions = {},
): Promise<number> {
  const now = options.now ?? new Date();
  const threadIdleMs = options.threadIdleMs ?? defaultThreadIdleMs;
  const maxPerTick = options.maxPerTick ?? defaultMaxPerTick;
  const busy = busyThreads(deps.db);
  let summarized = 0;

  for (const place of candidateThreads(deps.db)) {
    if (summarized >= maxPerTick) break;
    if (busy.has(place.thread.id)) continue;
    const agentMemberId = roomAnswerer(deps.db, place.channel);
    if (!agentMemberId) continue;
    if (agentIdleReviewMode(deps.db, agentMemberId) === "off") continue;

    const msgs = threadMessages(deps.db, place.thread.id);
    const last = msgs.at(-1);
    if (!last) continue;
    if (place.thread.summarizedMessageId === last.id) continue;
    if (now.getTime() - last.createdAt.getTime() < threadIdleMs) continue;

    const lite = msgs.map((m) => ({
      id: m.id,
      bodyMd: m.bodyMd,
      card: m.card,
      isHuman: m.userId !== null,
    }));
    if (onlyPhaticUpdates(lite, place.thread.summarizedMessageId)) {
      deps.db
        .update(thread)
        .set({ summarizedMessageId: last.id })
        .where(eq(thread.id, place.thread.id))
        .run();
      continue;
    }

    const handles = memberHandles(deps.db, place.channel.workspaceId);
    const transcript = msgs
      .map(
        (m) =>
          `@${handles.get(m.authorMemberId)?.handle ?? "unknown"}: ${m.bodyMd}`,
      )
      .join("\n\n")
      .slice(-readMax);
    try {
      await summarizeOne(deps, {
        workspaceId: place.channel.workspaceId,
        threadId: place.thread.id,
        isMain: place.thread.isMain,
        titled: place.thread.titled,
        currentTitle: place.thread.title,
        agentMemberId,
        lastMessageId: last.id,
        transcript,
        now,
      });
      summarized += 1;
    } catch (err) {
      deps.logger.warn(
        { err, threadId: place.thread.id },
        "idle thread summary failed",
      );
    }
  }
  return summarized;
}
