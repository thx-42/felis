import type { AgentHeader } from "@felis/shared";
import { actsForOwner } from "../agents/personal-guard.ts";
import { isOwnPrivateThread } from "../agents/seat.ts";
import { gatewayOfThread } from "../gateway/thread-context.ts";
import { goalOfThread } from "../goals/goal-rows.ts";
import { diagnosingUser } from "../health/diagnose-tool.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { isReviewThread } from "../proactive/session-resume.ts";
import { representedIn } from "../representative/ask-spaces.ts";
import { managingTools } from "../roles/agent-powers.ts";
import type { ExecuteDeps, Job } from "./execute.ts";
import type { McpRunTool } from "./mcp-catalog.ts";
import { projectsOfRun } from "./project-actions.ts";
import type { ToolsOf } from "./tools.ts";
import { toolsOffIn } from "./tools-off.ts";
import { uiPolicyOf } from "./ui-policy.ts";

/** What decides the tools a run is offered, whatever its engine. */
export function toolsOfRun(
  deps: ExecuteDeps,
  job: Job,
  agent: { header: AgentHeader; mcp?: McpRunTool[] | undefined },
): ToolsOf {
  const { db } = deps;
  return {
    ...agent,
    computersOnline: deps.computers !== undefined,
    locale: workspaceLocale(db, job.workspaceId),
    toolsOff: toolsOffIn(db, job.threadId),
    projects: projectsOfRun(deps, job).length > 0,
    spawner: deps.projects !== undefined,
    mac: deps.mac?.available(),
    freePages: uiPolicyOf(db, job.agentMemberId).freePages,
    goal: goalOfThread(db, job.threadId) !== undefined,
    gateway: gatewayOfThread(db, job.threadId) !== undefined,
    inReview: isReviewThread(db, job.threadId),
    diagnose: diagnosingUser(db, job) !== null,
    represents: representedIn(db, job) !== null,
    // A stranger's run of a personal agent has none of its powers (D-112).
    manages: actsForOwner(db, job)
      ? managingTools(db, job.workspaceId, job.agentMemberId)
      : undefined,
    // The library refuses its tools there anyway: none is offered.
    privateDm: isOwnPrivateThread(db, job.threadId),
  };
}
