import { eq } from "drizzle-orm";
import type { Logger } from "pino";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { run } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { speakerIn } from "../providers/account.ts";
import type { SecretRegistry } from "../secret-registry.ts";
import type { ExecuteDeps, Job } from "./execute.ts";
import { threadContext } from "./prompt.ts";

export type RunServiceDeps = Omit<
  ExecuteDeps,
  "notify" | "wakeups" | "registry"
> & {
  registry: SecretRegistry;
  logger?: Logger;
  /** An agent's turn ended: it answered, or it waits for a human (push, D-088). */
  onTurn?: ((job: Job, status: "done" | "waiting") => void) | undefined;
  /** A run stopped or waits for a human: its agent's computer may go. */
  onRunEnded?: ((agentMemberId: string) => void) | undefined;
  /** Set by the run service: a run stopped, its goal may go on (D-232). */
  onJobEnded?: ((job: Job) => void) | undefined;
  /** Whether sessions are named by a model after their first exchange (D-216). */
  namesSessions?: boolean | undefined;
  /** Goals take no turn while an update waits for the agents (D-237). */
  held?: (() => boolean) | undefined;
  /** Set by the run service when they are. */
  naming?: { after(threadId: string): void } | undefined;
};

/**
 * `requester` is who the run is for; left out, it is whoever spoke last in the
 * thread. A message passed from agent to agent carries its own (D-226).
 */
export function createJob(
  db: Database,
  threadId: string,
  agent: string,
  requester?: string | null,
): Job {
  const { workspace } = threadContext(db, threadId);
  const runId = newId();
  db.insert(run)
    .values({
      id: runId,
      threadId,
      agentMemberId: agent,
      status: "running",
      requesterUserId:
        requester === undefined ? (speakerIn(db, threadId) ?? null) : requester,
      // Both are filled in once the agent file has been read.
      providerId: "",
      model: "",
      startedAt: new Date(),
    })
    .run();
  return { runId, threadId, workspaceId: workspace.id, agentMemberId: agent };
}

export function jobOf(db: Database, runId: string) {
  const row = db.select().from(run).where(eq(run.id, runId)).get();
  if (!row) throw new AppError("NOT_FOUND", "runs:errors.runNotFound");
  const { workspace } = threadContext(db, row.threadId);
  const { threadId, agentMemberId, status } = row;
  return { runId, threadId, agentMemberId, workspaceId: workspace.id, status };
}
