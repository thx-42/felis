import {
  newSummaryCharacters,
  type SessionSummary,
  sessionSummarySchema,
  summaryMinimum,
} from "@felis/shared";
import { and, eq, inArray, ne } from "drizzle-orm";
import { cliSession, run, thread } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { memberHandles } from "../runs/member-handles.ts";
import {
  askWithoutTools,
  type ToollessAsk,
  type ToollessDeps,
} from "../runs/toolless.ts";
import { threadPlace } from "./access.ts";
import { modelHistory } from "./lineage.ts";
import { roomAnswerer } from "./room-members.ts";
import { threadWriter } from "./threads.ts";

/** Bound each model call without dropping the beginning of a long thread. */
const readMax = 40_000;
const active = new Set<string>();

type Trigger = { runId: string; agentMemberId: string; messageId: string };
export async function summarizeSession(
  deps: ToollessDeps,
  userId: string,
  threadId: string,
  signal: AbortSignal,
  trigger?: Trigger,
): Promise<SessionSummary> {
  const { workspaceId } = threadWriter(deps.db, userId, threadId);
  if (active.has(threadId))
    throw new AppError("SUMMARY_BUSY", "chat:errors.summaryBusy");
  active.add(threadId);
  try {
    return await generate(deps, userId, workspaceId, threadId, signal, trigger);
  } finally {
    active.delete(threadId);
  }
}

async function generate(
  deps: ToollessDeps,
  userId: string,
  workspaceId: string,
  threadId: string,
  signal: AbortSignal,
  trigger?: Trigger,
) {
  const place = threadPlace(deps.db, threadId);
  const agentMemberId =
    trigger?.agentMemberId ?? (place && roomAnswerer(deps.db, place.channel));
  const handles = memberHandles(deps.db, workspaceId);
  requireIdle(deps, threadId, trigger?.runId);
  const { rows, recap } = modelHistory(deps.db, threadId);
  const messages = trigger
    ? rows.filter((row) => row.id < trigger.messageId)
    : rows;
  const own = messages.filter((row) => row.threadId === threadId);
  if (
    newSummaryCharacters(own, place?.thread.summarizedThrough) < summaryMinimum
  ) {
    throw new AppError("SUMMARY_TOO_SOON", "chat:errors.summaryTooSoon", {
      params: { minimum: summaryMinimum },
    });
  }
  const lines = messages
    .filter((row) => !row.hidden && row.bodyMd.trim() !== "")
    .map((row) => `@${handles.get(row.authorMemberId)?.handle}: ${row.bodyMd}`);
  if (!place || !agentMemberId || !lines.length) {
    throw nothingToSummarize();
  }
  const locale = workspaceLocale(deps.db, workspaceId);
  const answer = await compact(
    deps,
    {
      workspaceId,
      agentMemberId,
      userId,
      schema: sessionSummarySchema,
      locale,
      signal: AbortSignal.any([signal, AbortSignal.timeout(120_000)]),
    },
    lines,
    recap?.text,
  );
  requireIdle(deps, threadId, trigger?.runId);
  threadWriter(deps.db, userId, threadId);
  const title = answer.title.trim().slice(0, 60) || place.thread.title;
  const summary = answer.summary;
  deps.db.transaction((tx) => {
    tx.update(thread)
      .set({
        summary,
        summarizedAt: new Date(),
        summarizedThrough: own.at(-1)?.id,
        ...(!trigger && !place.thread.isMain && { title, titled: true }),
      })
      .where(eq(thread.id, threadId))
      .run();
    // A resumed CLI would still remember the entire pre-compaction transcript.
    tx.delete(cliSession).where(eq(cliSession.threadId, threadId)).run();
  });
  return { title, summary };
}

function nothingToSummarize() {
  return new AppError("NOTHING_TO_SUMMARIZE", "chat:errors.nothingToSummarize");
}

function requireIdle({ db }: ToollessDeps, threadId: string, owner?: string) {
  if (
    db
      .select({ id: run.id })
      .from(run)
      .where(
        and(
          eq(run.threadId, threadId),
          owner ? ne(run.id, owner) : undefined,
          inArray(run.status, ["running", "waiting"]),
        ),
      )
      .get()
  ) {
    throw new AppError("SUMMARY_RUNNING", "chat:errors.summaryRunning");
  }
}

/** Keep messages together where possible, including the final short replies. */
function* blocks(lines: string[]) {
  let block = "";
  for (const line of lines) {
    if (block && block.length + line.length + 2 > readMax) {
      yield block;
      block = "";
    }
    block += (block ? "\n\n" : "") + line;
    while (block.length > readMax) {
      yield block.slice(0, readMax);
      block = block.slice(readMax);
    }
  }
  if (block) yield block;
}

async function compact(
  deps: ToollessDeps,
  ask: Omit<ToollessAsk, "message" | "instructions">,
  lines: string[],
  previous?: string,
) {
  const parts = previous ? [previous] : [];
  let title = "";
  for (const message of blocks(lines)) {
    // A small remainder costs less to keep verbatim than to summarize again.
    if (message.length < 1000) {
      parts.push(message);
      continue;
    }
    const limit = Math.ceil(message.length / 4);
    const instructions = translate(ask.locale, "chat:sessions.summarize", {
      limit,
    });
    const answer = sessionSummarySchema.parse(
      await askWithoutTools(deps, {
        ...ask,
        instructions,
        message,
        small: true,
      }),
    );
    const condensed = answer.summary.trim();
    if (!condensed || condensed.length >= message.length)
      throw nothingToSummarize();
    parts.push(condensed);
    title ||= answer.title;
  }
  return { title, summary: parts.join("\n\n") };
}
