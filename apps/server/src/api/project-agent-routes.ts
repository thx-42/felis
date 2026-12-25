import {
  agentEditsSchema,
  projectAgentRightsSchema,
  projectLeadSchema,
  projectThreadSchema,
  setProjectAgentRightSchema,
  setProjectLeadSchema,
} from "@felis/shared";
import { type Context, Hono } from "hono";
import { openProjectThread } from "../chat/project-thread.ts";
import type { Database } from "../db/database.ts";
import {
  assertMayLend,
  projectAgentRights,
  setProjectAgentRight,
} from "../projects/agent-rights.ts";
import type { ProjectAgents } from "../projects/project-agents.ts";
import { projectLead, setProjectLead } from "../projects/project-lead.ts";
import type { SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

const base = "/workspaces/:workspaceId/projects/:projectId";

type ProjectIdOf = (context: Context<SessionEnv>) => string;

/**
 * The agents of a project (D-141): their rights, set by the humans who may
 * change the project (an agent never reaches these routes, so never changes
 * its own), and where they last wrote.
 */
export function projectAgentRoutes(
  db: Database,
  projectAgents: ProjectAgents | undefined,
  projectIdOf: ProjectIdOf,
) {
  return new Hono<SessionEnv>()
    .get(`${base}/agents`, (context) => {
      const projectId = projectIdOf(context);
      const workspaceId = context.req.param("workspaceId");
      return context.json(
        projectAgentRightsSchema.parse(
          projectAgentRights(db, workspaceId, projectId),
        ),
      );
    })
    .put(
      `${base}/agents/:agentId`,
      jsonBody(setProjectAgentRightSchema),
      (context) => {
        const projectId = projectIdOf(context);
        const workspaceId = context.req.param("workspaceId");
        const agentId = context.req.param("agentId");
        const { right } = context.req.valid("json");
        // Whoever runs the project may still take the right back.
        if (right !== "none") assertMayLend(db, context.var.userId, agentId);
        setProjectAgentRight(db, { workspaceId, projectId, agentId, right });
        return context.json(
          projectAgentRightsSchema.parse(
            projectAgentRights(db, workspaceId, projectId),
          ),
        );
      },
    )
    .get(`${base}/lead`, (context) =>
      context.json(
        projectLeadSchema.parse(
          projectLead(db, {
            workspaceId: context.req.param("workspaceId"),
            projectId: projectIdOf(context),
          }),
        ),
      ),
    )
    .put(`${base}/lead`, jsonBody(setProjectLeadSchema), (context) =>
      context.json(
        projectLeadSchema.parse(
          setProjectLead(db, {
            userId: context.var.userId,
            workspaceId: context.req.param("workspaceId"),
            projectId: projectIdOf(context),
            lead: context.req.valid("json").lead,
          }),
        ),
      ),
    )
    .post(`${base}/thread`, (context) => {
      const threadId = openProjectThread(db, {
        userId: context.var.userId,
        workspaceId: context.req.param("workspaceId"),
        projectId: projectIdOf(context),
      });
      return context.json(projectThreadSchema.parse({ threadId }));
    })
    .get(`${base}/agent-edits`, (context) => {
      const projectId = projectIdOf(context);
      const edits = projectAgents?.edits.recent(projectId) ?? [];
      return context.json(agentEditsSchema.parse({ edits }));
    });
}
