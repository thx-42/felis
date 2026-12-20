import type { AgentHeader } from "@felis/shared";
import { eq } from "drizzle-orm";
import { actsForOwner } from "../agents/personal-guard.ts";
import { thread } from "../db/schema.ts";
import { goalOfThread } from "../goals/goal-rows.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { managingTools } from "../roles/agent-powers.ts";
import type { ExecuteDeps, Job } from "./execute.ts";
import type { McpRunTool } from "./mcp-catalog.ts";
import { projectsOfRun } from "./project-actions.ts";
import type { ToolsOf } from "./tools.ts";
import { toolsOffIn } from "./tools-off.ts";

/** What decides the tools a run is offered, whatever its engine. */
export function toolsOfRun(
  deps: ExecuteDeps,
  job: Job,
  agent: { header: AgentHeader; mcp?: McpRunTool[] | undefined },
): ToolsOf {
  const { db } = deps;
  const row = db
    .select({
      hidden: thread.hidden,
      forGoal: thread.forGoal,
      workflowRunId: thread.workflowRunId,
    })
    .from(thread)
    .where(eq(thread.id, job.threadId))
    .get();
  const inReview =
    row?.hidden === true && !row.forGoal && row.workflowRunId === null;
  return {
    ...agent,
    computersOnline: deps.computers !== undefined,
    locale: workspaceLocale(db, job.workspaceId),
    toolsOff: toolsOffIn(db, job.threadId),
    projects: projectsOfRun(deps, job).length > 0,
    spawner: deps.projects !== undefined,
    mac: deps.mac?.available(),
    goal: goalOfThread(db, job.threadId) !== undefined,
    inReview,
    // A stranger's run of a personal agent has none of its powers (D-112).
    manages: actsForOwner(db, job)
      ? managingTools(db, job.workspaceId, job.agentMemberId)
      : undefined,
  };
}
