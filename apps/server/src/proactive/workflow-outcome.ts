import { and, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { workflowRun, workflowStep } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";

type Step = typeof workflowStep.$inferInsert;

export function saveStep(db: Database, step: Step): void {
  db.insert(workflowStep)
    .values(step)
    .onConflictDoUpdate({
      target: [workflowStep.workflowRunId, workflowStep.nodeId],
      set: step,
    })
    .run();
}

/** Records a failed step; a deleted run takes its steps with it, not an error. */
export function saveStepFailure(
  db: Database,
  input: {
    workflowRunId: string;
    nodeId: string;
    startedAt: Date;
    endedAt: Date;
    signal: AbortSignal;
    workspaceId: string;
    error: unknown;
  },
): void {
  if (input.signal.aborted) {
    const exists = db
      .select({ id: workflowRun.id })
      .from(workflowRun)
      .where(eq(workflowRun.id, input.workflowRunId))
      .get();
    if (!exists) return;
  }
  saveStep(db, {
    workflowRunId: input.workflowRunId,
    nodeId: input.nodeId,
    status: "failed",
    error: input.signal.aborted
      ? stoppedText(db, input.workspaceId)
      : errorText(input.error),
    startedAt: input.startedAt,
    endedAt: input.endedAt,
  });
}

export type RunResult = {
  workflowRunId: string;
  status: "done" | "silent" | "failed" | "interrupted";
};

export function errorText(error: unknown): string {
  if (error instanceof AppError) return error.message;
  return error instanceof Error ? error.message : String(error);
}

export function finish(
  db: Database,
  id: string,
  set: Partial<typeof workflowRun.$inferInsert>,
): void {
  db.update(workflowRun)
    .set(set)
    .where(and(eq(workflowRun.id, id), eq(workflowRun.status, "running")))
    .run();
}

export function stoppedText(db: Database, workspaceId: string): string {
  return translate(
    workspaceLocale(db, workspaceId),
    "runs:errors.workflowStopped",
  );
}

export function stoppedRun(
  db: Database,
  input: { workflowRunId: string; workspaceId: string; endedAt: Date },
): RunResult {
  finish(db, input.workflowRunId, {
    status: "interrupted",
    error: stoppedText(db, input.workspaceId),
    endedAt: input.endedAt,
  });
  return { workflowRunId: input.workflowRunId, status: "interrupted" };
}

export function failedRun(
  db: Database,
  input: { workflowRunId: string; error: unknown; endedAt: Date },
): RunResult {
  finish(db, input.workflowRunId, {
    status: "failed",
    error: errorText(input.error),
    endedAt: input.endedAt,
  });
  return { workflowRunId: input.workflowRunId, status: "failed" };
}
