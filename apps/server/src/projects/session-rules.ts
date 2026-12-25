import type { SessionMode, SessionResponder } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { retired } from "../agents/retired.ts";
import { homeOf } from "../agents/seat.ts";
import type { Database } from "../db/database.ts";
import { machine, project, provider } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { agentProjects } from "./agent-rights.ts";
import { shellQuote } from "./project-clone.ts";
import { GIT, type Link, runGit } from "./project-git-exec.ts";

export type Who = { userId: string; workspaceId: string; projectId: string };

/** Only a working agent that may edit the project leads a session in it. */
export function requireEditor(
  db: Database,
  who: Who,
  agentMemberId: string,
): void {
  if (retired(db, agentMemberId)) {
    throw new AppError("NOT_FOUND", "projects:errors.sessionAgentGone");
  }
  const found = agentProjects(db, who.workspaceId, agentMemberId).find(
    (entry) => entry.project.id === who.projectId,
  );
  if (found?.right !== "edit") {
    throw new AppError(
      "SESSION_AGENT_NO_RIGHT",
      "projects:errors.sessionAgentNoRight",
    );
  }
}

/** A bare model must be one of the providers the agent's home workspace has. */
export function requireResponder(
  db: Database,
  agentMemberId: string,
  responder: SessionResponder | undefined,
): void {
  if (responder?.kind !== "model") return;
  const found = db
    .select({ id: provider.id })
    .from(provider)
    .where(
      and(
        eq(provider.workspaceId, homeOf(db, agentMemberId)),
        eq(provider.name, responder.provider),
      ),
    )
    .get();
  if (found === undefined) {
    throw new AppError(
      "SESSION_PROVIDER_UNKNOWN",
      "projects:errors.sessionProviderUnknown",
      { params: { name: responder.provider } },
    );
  }
}

/** Supervised where nothing isolates the agent from the person's files; else edits accepted (D-176). */
export function defaultMode(db: Database, projectId: string): SessionMode {
  const row = db
    .select({ description: machine.description })
    .from(project)
    .innerJoin(machine, eq(machine.id, project.machineId))
    .where(eq(project.id, projectId))
    .get();
  return row?.description?.isolation === "folder" ? "supervised" : "edits";
}

/** A branch of its own starts from a commit: a new repository has none yet. */
export async function requireCommit(
  link: Link,
  projectId: string,
  base: string,
) {
  const found = await runGit(
    link,
    projectId,
    `${GIT} rev-parse --verify --quiet ${shellQuote(`${base}^{commit}`)}`,
  );
  if (found.exitCode !== 0) {
    throw new AppError("SESSION_NO_COMMIT", "projects:errors.sessionNoCommit", {
      params: { base },
    });
  }
}

/** A session may take a branch that exists, unless the project has it checked out. */
export async function requireExistingBranch(
  link: Link,
  projectId: string,
  branch: string,
  current: string,
) {
  const found = await runGit(
    link,
    projectId,
    `${GIT} rev-parse --verify --quiet ${shellQuote(`refs/heads/${branch}`)}`,
  );
  if (found.exitCode !== 0) {
    throw new AppError(
      "SESSION_BRANCH_UNKNOWN",
      "projects:errors.sessionBranchUnknown",
      { params: { branch } },
    );
  }
  if (branch === current) {
    throw new AppError(
      "SESSION_BRANCH_CURRENT",
      "projects:errors.sessionBranchCurrent",
      { params: { branch } },
    );
  }
}
