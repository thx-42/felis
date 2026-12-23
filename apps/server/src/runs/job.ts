import { and, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { member, run } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { type Speaker, speakerMemberIn } from "../providers/account.ts";
import type { SecretRegistry } from "../secret-registry.ts";
import type { ExecuteDeps, Job } from "./execute.ts";
import { threadContext } from "./prompt.ts";

export type RunServiceDeps = Omit<
  ExecuteDeps,
  "notify" | "wakeups" | "registry"
> & {
  registry: SecretRegistry;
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
  requester?: string | null | Speaker,
): Job {
  const { workspace } = threadContext(db, threadId);
  const runId = newId();
  const asked = requesterOf(db, workspace.id, threadId, requester);
  db.insert(run)
    .values({
      id: runId,
      threadId,
      agentMemberId: agent,
      status: "running",
      requesterUserId: asked.userId,
      requesterMemberId: asked.memberId,
      // Both are filled in once the agent file has been read.
      providerId: "",
      model: "",
      startedAt: new Date(),
    })
    .run();
  return { runId, threadId, workspaceId: workspace.id, agentMemberId: agent };
}

/** The human a new run works for, as an account and as a member (D-296). */
function requesterOf(
  db: Database,
  workspaceId: string,
  threadId: string,
  requester: string | null | Speaker | undefined,
): Speaker {
  // A run started again keeps the one it was for, account or not (D-297).
  if (typeof requester === "object" && requester !== null) return requester;
  if (requester === undefined) {
    const speaker = speakerMemberIn(db, threadId);
    if (!speaker) return { userId: null, memberId: null };
    if (speaker.memberId || !speaker.userId) return speaker;
    requester = speaker.userId;
  }
  if (requester === null) return { userId: null, memberId: null };
  const seat = db
    .select({ id: member.id })
    .from(member)
    .where(
      and(eq(member.userId, requester), eq(member.workspaceId, workspaceId)),
    )
    .get();
  return { userId: requester, memberId: seat?.id ?? null };
}

export function jobOf(db: Database, runId: string) {
  const row = db.select().from(run).where(eq(run.id, runId)).get();
  if (!row) throw new AppError("NOT_FOUND", "runs:errors.runNotFound");
  const { workspace } = threadContext(db, row.threadId);
  const { threadId, agentMemberId, status } = row;
  const requester: Speaker = {
    userId: row.requesterUserId,
    memberId: row.requesterMemberId,
  };
  return {
    runId,
    threadId,
    agentMemberId,
    workspaceId: workspace.id,
    status,
    requester,
  };
}
