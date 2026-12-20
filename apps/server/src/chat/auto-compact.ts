import {
  newSummaryCharacters,
  runUsageSchema,
  summaryMinimum,
} from "@felis/shared";
import { and, desc, eq, gt } from "drizzle-orm";
import { run } from "../db/schema.ts";
import type { ExecuteDeps, Job } from "../runs/execute.ts";
import { threadPlace } from "./access.ts";
import { modelHistory } from "./lineage.ts";
import { summarizeSession } from "./summarize.ts";

const ceiling = 400_000;

export async function autoCompact(
  deps: ExecuteDeps,
  job: Job,
  signal: AbortSignal,
  model: string,
  provider: string,
) {
  const { db } = deps;
  const { posted, threadId, agentMemberId, runId } = job;
  if (!posted) return;
  try {
    const thread = threadPlace(db, threadId)?.thread;
    if (!thread || thread.hidden || thread.temporary) return;
    const window = deps.pricing?.contextOf(model, provider);
    const threshold = window
      ? Math.min(ceiling, Math.ceil(window * 0.45))
      : ceiling;
    const last = db
      .select({ usage: run.usageJson })
      .from(run)
      .where(
        and(
          eq(run.threadId, threadId),
          eq(run.agentMemberId, agentMemberId),
          eq(run.model, model),
          eq(run.status, "done"),
          thread.summarizedAt
            ? gt(run.startedAt, thread.summarizedAt)
            : undefined,
        ),
      )
      .orderBy(desc(run.id))
      .get();
    const measured = runUsageSchema.safeParse(last?.usage).data?.contextTokens;
    if (measured !== undefined && measured < threshold) return;
    const { rows, recap } = modelHistory(db, threadId);
    const current = rows.find((row) => row.id === posted.messageId);
    if (!current || current.hidden) return;
    const past = rows.filter((row) => row.id < current.id);
    if (
      newSummaryCharacters(past.filter((row) => row.threadId === threadId)) <
      summaryMinimum
    )
      return;
    // Legacy runs and providers without usage only have the visible text.
    if (
      measured === undefined &&
      Math.ceil((newSummaryCharacters(past) + (recap?.text.length ?? 0)) / 4) <
        threshold
    )
      return;
    await summarizeSession(deps, posted.userId, threadId, signal, {
      runId,
      agentMemberId,
      messageId: current.id,
    });
  } catch {
    signal.throwIfAborted();
    deps.logger?.warn(
      { runId },
      "Automatic compaction failed; keeping the original history",
    );
  }
}
