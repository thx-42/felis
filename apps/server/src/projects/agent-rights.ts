import type {
  Project,
  ProjectAgentRight,
  ProjectAgentRights,
} from "@felis/shared";
import { and, asc, eq } from "drizzle-orm";
import { ownerOfAgent } from "../agents/personal-guard.ts";
import type { Database } from "../db/database.ts";
import { member, project, projectAgentRight } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { workspaceAgents } from "../mcp/grants.ts";
import { toProject } from "./project-store.ts";

export type AgentProject = { project: Project; right: "read" | "edit" };

/** The agent behind a member; a human has none. */
export function agentOf(db: Database, agentMemberId: string): string | null {
  const row = db
    .select({ agentId: member.agentId })
    .from(member)
    .where(eq(member.id, agentMemberId))
    .get();
  return row?.agentId ?? null;
}

/** The projects of the workspace the agent may read or change (D-141). */
export function agentProjects(
  db: Database,
  workspaceId: string,
  agentMemberId: string,
): AgentProject[] {
  const agentId = agentOf(db, agentMemberId);
  if (agentId === null) return [];
  return db
    .select({ row: project, right: projectAgentRight.right })
    .from(projectAgentRight)
    .innerJoin(project, eq(project.id, projectAgentRight.projectId))
    .where(
      and(
        eq(projectAgentRight.agentId, agentId),
        eq(project.workspaceId, workspaceId),
      ),
    )
    .orderBy(asc(project.name))
    .all()
    .filter(({ row }) => row.state !== "archived")
    .map(({ row, right }) => ({ project: toProject(row), right }));
}

/** The agents of the workspace and their right on the project. */
export function projectAgentRights(
  db: Database,
  workspaceId: string,
  projectId: string,
): ProjectAgentRights {
  const given = new Map(
    db
      .select()
      .from(projectAgentRight)
      .where(eq(projectAgentRight.projectId, projectId))
      .all()
      .map((row) => [row.agentId, row.right]),
  );
  return {
    agents: workspaceAgents(db, workspaceId).map((row) => ({
      agentId: row.agentId,
      right: given.get(row.agentId) ?? "none",
    })),
  };
}

/** Only its owner lends a personal agent to a project. */
export function assertMayLend(
  db: Database,
  userId: string,
  agentId: string,
): void {
  const owner = ownerOfAgent(db, agentId);
  if (owner !== null && owner !== userId) {
    throw new AppError("FORBIDDEN", "projects:errors.personalAgent");
  }
}

/** A human sets an agent's right on a project; `none` removes it. */
export function setProjectAgentRight(
  db: Database,
  input: {
    workspaceId: string;
    projectId: string;
    agentId: string;
    right: ProjectAgentRight;
  },
): void {
  const { projectId, agentId, right } = input;
  const known = workspaceAgents(db, input.workspaceId).some(
    (row) => row.agentId === agentId,
  );
  if (!known) throw new AppError("NOT_FOUND", "agents:errors.agentNotFound");
  const key = and(
    eq(projectAgentRight.projectId, projectId),
    eq(projectAgentRight.agentId, agentId),
  );
  if (right === "none") {
    db.delete(projectAgentRight).where(key).run();
    return;
  }
  db.insert(projectAgentRight)
    .values({ projectId, agentId, right })
    .onConflictDoUpdate({
      target: [projectAgentRight.projectId, projectAgentRight.agentId],
      set: { right },
    })
    .run();
}
