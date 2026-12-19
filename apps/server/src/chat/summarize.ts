import {
  newSummaryMessages,
  type SessionSummary,
  sessionSummarySchema,
  summaryMinimum,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { thread } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { memberHandles } from "../runs/prompt.ts";
import { askWithoutTools, type ToollessDeps } from "../runs/toolless.ts";
import { threadPlace } from "./access.ts";
import { contextMessages } from "./lineage.ts";
import { roomAnswerer } from "./room-members.ts";
import { threadWriter } from "./threads.ts";

/** What is read of a long conversation: its end matters most. */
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
  const messages = contextMessages(deps.db, threadId);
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
    .join("\n\n")
    .slice(-readMax);
  if (!place || !agentMemberId || !text) {
    throw nothingToSummarize();
  }
  const locale = workspaceLocale(deps.db, workspaceId);
  const answer = sessionSummarySchema.parse(
    await askWithoutTools(deps, {
      workspaceId,
      agentMemberId,
      userId,
      instructions: translate(locale, "chat:sessions.summarize"),
      message: text,
      schema: sessionSummarySchema,
      locale,
      signal: AbortSignal.any([signal, AbortSignal.timeout(120_000)]),
    }),
  );
  const title = answer.title.trim().slice(0, 60) || place.thread.title;
  const summary = answer.summary.trim().slice(0, 2000);
  if (!summary) throw nothingToSummarize();
  deps.db
    .update(thread)
    // The room's own conversation keeps its name.
    .set({
      summary,
      summarizedAt: new Date(),
      summarizedThrough: own.at(-1)?.id,
      ...(!place.thread.isMain && { title, titled: true }),
    })
    .where(eq(thread.id, threadId))
    .run();
  return { title, summary };
}

function nothingToSummarize() {
  return new AppError("NOTHING_TO_SUMMARIZE", "chat:errors.nothingToSummarize");
}
