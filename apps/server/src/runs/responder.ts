import type { AgentFile } from "@felis/shared";
import { eq } from "drizzle-orm";
import { seatFileFor } from "../agents/personal-guard.ts";
import type { Database } from "../db/database.ts";
import { agent, member } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { goalOf, goalOfThread } from "../goals/goal-rows.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { sessionOfThread } from "../projects/project-sessions.ts";
import { relayed } from "./relay.ts";

type Run = {
  runId: string;
  agentMemberId: string;
  threadId: string;
  workspaceId: string;
};

/** A goal's effort overrides the agent's own while it works on that goal. */
function withGoalEffort(
  db: Database,
  threadId: string,
  header: AgentFile["header"],
): AgentFile["header"] {
  const row = goalOfThread(db, threadId);
  const root = row ? goalOf(db, row.rootId) : undefined;
  return root?.effort ? { ...header, effort: root.effort } : header;
}

/**
 * The file a run answers with. Usually the agent's own; in a session whose
 * responder is a bare model, its provider, model and effort replace the
 * agent's and its persona gives way to a plain assistant brief (D-175).
 * When its account is full, the space's relay answers for it. A model a human
 * picked for a session is never replaced.
 * The agent stays the identity: its rights and its place are the run's.
 */
export async function runFileOf(db: Database, job: Run): Promise<AgentFile> {
  const file = await seatFileFor(db, job);
  const session = sessionOfThread(db, job.threadId);
  const { responder } = session ?? {};
  if (session?.state !== "active" || responder?.kind !== "model") {
    return {
      ...file,
      header: withGoalEffort(db, job.threadId, relayed(db, job, file.header)),
    };
  }
  const { effort: _effort, effortMax: _effortMax, ...header } = file.header;
  return {
    header: {
      ...header,
      provider: responder.provider,
      model: responder.model,
      ...(responder.effort !== undefined && { effort: responder.effort }),
    },
    body: translate(
      workspaceLocale(db, job.workspaceId),
      "runs:prompt.modelOnly",
    ),
  };
}

export function agentFileOf(db: Database, agentMemberId: string): string {
  const row = db
    .select({ filePath: agent.filePath })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(eq(member.id, agentMemberId))
    .get();
  if (!row) throw new AppError("NOT_FOUND", "runs:errors.agentNotFound");
  return row.filePath;
}
