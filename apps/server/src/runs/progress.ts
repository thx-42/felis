import type { Logger } from "pino";
import { z } from "zod";

/** The journal events the Gateway follows while an agent answers. */
export const runProgressEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("run.activity"), tool: z.string().nullable() }),
  z.object({ type: z.literal("run.text"), delta: z.string() }),
]);
export type RunProgressEvent = z.infer<typeof runProgressEventSchema>;

export type RunProgressJob = {
  runId: string;
  threadId: string;
  workspaceId: string;
  agentMemberId?: string | undefined;
};

export type OnRunProgress = (
  job: RunProgressJob,
  event: RunProgressEvent,
) => void;

/** Tells listeners about a run's progress; never breaks the run. */
export function emitProgress(
  deps: {
    onProgress?: OnRunProgress | undefined;
    logger?: Logger | undefined;
  },
  job: RunProgressJob,
  event: RunProgressEvent,
): void {
  if (!deps.onProgress) return;
  const target: RunProgressJob = {
    runId: job.runId,
    threadId: job.threadId,
    workspaceId: job.workspaceId,
    ...(job.agentMemberId !== undefined && {
      agentMemberId: job.agentMemberId,
    }),
  };
  try {
    deps.onProgress(target, event);
  } catch (error) {
    deps.logger?.warn(
      { err: error, runId: job.runId, threadId: job.threadId },
      "Run progress hook failed",
    );
  }
}
