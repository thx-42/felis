import {
  newSummaryMessages,
  type SessionSummary,
  sessionSummarySchema,
  summaryMinimum,
} from "@felis/shared";
import { and, eq, inArray } from "drizzle-orm";
import { cliSession, run, thread } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { memberHandles } from "../runs/prompt.ts";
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

/**
 * Asks the conversation's agent what it came to, without any tool, and keeps
 * the answer with it. Only on request: it spends the account's tokens.
 */
export async function summarizeSession(
  deps: ToollessDeps,
  userId: string,
  threadId: string,
  signal: AbortSignal,
): Promise<SessionSummary> {
  const { workspaceId } = threadWriter(deps.db, userId, threadId);
  if (active.has(threadId))
    throw new AppError("SUMMARY_BUSY", "chat:errors.summaryBusy");
  active.add(threadId);
  try {
    return await generate(deps, userId, workspaceId, threadId, signal);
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
) {
  const place = threadPlace(deps.db, threadId);
  const agentMemberId = place && roomAnswerer(deps.db, place.channel);
  const handles = memberHandles(deps.db, workspaceId);
  requireIdle(deps, threadId);
  const { rows: messages, recap } = modelHistory(deps.db, threadId);
  const own = messages.filter((row) => row.threadId === threadId);
  if (
    newSummaryMessages(own, place?.thread.summarizedThrough) < summaryMinimum
  ) {
    throw new AppError("SUMMARY_TOO_SOON", "chat:errors.summaryTooSoon", {
      params: { minimum: summaryMinimum },
    });
  }
  const text = messages
    .filter((row) => !row.hidden && row.bodyMd.trim() !== "")
    .map((row) => `@${handles.get(row.authorMemberId)?.handle}: ${row.bodyMd}`)
    .join("\n\n");
  if (!place || !agentMemberId || !text) {
    throw nothingToSummarize();
  }
  const locale = workspaceLocale(deps.db, workspaceId);
  const answer = await compact(
    deps,
    {
      workspaceId,
      agentMemberId,
      userId,
      instructions: translate(locale, "chat:sessions.summarize"),
      schema: sessionSummarySchema,
      locale,
      signal: AbortSignal.any([signal, AbortSignal.timeout(120_000)]),
    },
    text,
    recap?.text,
  );
  requireIdle(deps, threadId);
  threadWriter(deps.db, userId, threadId);
  const title = answer.title.trim().slice(0, 60) || place.thread.title;
  const summary = answer.summary;
  deps.db.transaction((tx) => {
    tx.update(thread)
      .set({
        summary,
        summarizedAt: new Date(),
        summarizedThrough: own.at(-1)?.id,
        ...(!place.thread.isMain && { title, titled: true }),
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

function requireIdle({ db }: ToollessDeps, threadId: string) {
  if (
    db
      .select({ id: run.id })
      .from(run)
      .where(
        and(
          eq(run.threadId, threadId),
          inArray(run.status, ["running", "waiting"]),
        ),
      )
      .get()
  ) {
    throw new AppError("SUMMARY_RUNNING", "chat:errors.summaryRunning");
  }
}

async function compact(
  deps: ToollessDeps,
  ask: Omit<ToollessAsk, "message">,
  text: string,
  previous = "",
) {
  let answer = { title: "", summary: previous };
  for (let offset = 0; offset < text.length; offset += readMax) {
    const part = text.slice(offset, offset + readMax);
    const message = answer.summary
      ? `${translate(ask.locale, "chat:sessions.context")}\n${answer.summary}\n\n${part}`
      : part;
    answer = sessionSummarySchema.parse(
      await askWithoutTools(deps, { ...ask, message }),
    );
    answer.summary = answer.summary.trim().slice(0, 2000);
    if (!answer.summary) throw nothingToSummarize();
  }
  return answer;
}
