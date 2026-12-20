import { type SessionSummary, sessionSummarySchema } from "@felis/shared";
import { and, eq } from "drizzle-orm";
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

/** Builds a truncated transcript of a conversation for summarization. */
export function formatTranscript(
  db: ToollessDeps["db"],
  workspaceId: string,
  threadId: string,
): string {
  const handles = memberHandles(db, workspaceId);
  return contextMessages(db, threadId)
    .filter((row) => !row.hidden && row.bodyMd.trim() !== "")
    .map(
      (row) =>
        `@${handles.get(row.authorMemberId)?.handle ?? "unknown"}: ${row.bodyMd}`,
    )
    .join("\n\n")
    .slice(-readMax);
}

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
  const place = threadPlace(deps.db, threadId);
  const agentMemberId = place && roomAnswerer(deps.db, place.channel);
  const text = formatTranscript(deps.db, workspaceId, threadId);
  if (!place || !agentMemberId || !text) {
    throw new AppError(
      "NOTHING_TO_SUMMARIZE",
      "chat:errors.nothingToSummarize",
    );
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
  deps.db
    .update(thread)
    // The room's own conversation keeps its name.
    .set({ summary, ...(!place.thread.isMain && { title, titled: true }) })
    .where(and(eq(thread.id, threadId)))
    .run();
  return { title, summary };
}
