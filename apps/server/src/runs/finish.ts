import type { Card, RunUsage } from "@felis/shared";
import { eq } from "drizzle-orm";
import { postMessage } from "../chat/post-message.ts";
import type { Database } from "../db/database.ts";
import { run } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import type { Job } from "./execute.ts";
import { appendEvent, runText } from "./journal.ts";
import { runCalls } from "./tool-calls.ts";

export function postedChars(db: Database, runId: string): number {
  return (
    db
      .select({ chars: run.postedChars })
      .from(run)
      .where(eq(run.id, runId))
      .get()?.chars ?? 0
  );
}

export type Outcome =
  | { status: "done"; usage: RunUsage | undefined; card?: Card | undefined }
  | { status: "cancelled"; usage?: RunUsage | undefined }
  | {
      status: "error" | "interrupted";
      error: string;
      usage?: RunUsage | undefined;
    };

/**
 * Ends a run: whatever text arrived becomes the agent's message, then the run
 * and its closing event are recorded, all at once.
 */
export function finishRun(db: Database, job: Job, requested: Outcome): void {
  const { runId, threadId, workspaceId } = job;
  const whole = runText(db, runId);
  const text = whole.slice(postedChars(db, runId));
  const card = requested.status === "done" ? requested.card : undefined;
  const acted = runCalls(db, runId).length > 0;
  const outcome: Outcome =
    requested.status === "done" && !whole.trim() && !card && !acted
      ? {
          status: "error",
          error: translate(
            workspaceLocale(db, workspaceId),
            "runs:errors.emptyAnswer",
          ),
          usage: requested.usage,
        }
      : requested;
  db.transaction(() => {
    const messageId =
      text.trim() || card
        ? postMessage(db, {
            threadId,
            authorMemberId: job.agentMemberId,
            bodyMd: text.trim(),
            runId,
            ...(card && { card }),
          }).id
        : null;
    db.update(run)
      .set({
        status: outcome.status,
        endedAt: new Date(),
        ...("error" in outcome && { error: outcome.error }),
        ...("usage" in outcome &&
          outcome.usage && { usageJson: outcome.usage }),
      })
      .where(eq(run.id, runId))
      .run();
    const ref = { runId, threadId, messageId };
    if (outcome.status === "done" || outcome.status === "cancelled") {
      appendEvent(db, workspaceId, "run.finished", {
        ...ref,
        status: outcome.status,
      });
    } else {
      appendEvent(db, workspaceId, "run.failed", {
        ...ref,
        status: outcome.status,
        error: outcome.error,
      });
    }
  });
}
