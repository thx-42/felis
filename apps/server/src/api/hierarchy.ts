import {
  type AgentFile,
  type AgentHierarchy,
  agentHierarchySchema,
} from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { readAgentFile, writeAgentFile } from "../agents/agent-store.ts";
import type { Database } from "../db/database.ts";
import { handle, member, workspace } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import {
  removeSchedules,
  setHeartbeatSchedule,
} from "../proactive/scheduler.ts";
import { agentOf } from "./computer.ts";
import type { SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

/** The human a handle names in the workspace, if any. */
function humanNamed(db: Database, workspaceId: string, name: string) {
  return db
    .select({ userId: member.userId })
    .from(handle)
    .innerJoin(member, eq(member.userId, handle.userId))
    .where(and(eq(handle.handle, name), eq(member.workspaceId, workspaceId)))
    .get();
}

const refuse = (name: string) =>
  new AppError("INVALID_REQUEST", "api:errors.hierarchyNotHuman", {
    params: { handle: name },
  });

function view(file: AgentFile): AgentHierarchy {
  const { directLine, heartbeat, manageReports, launchGoals } = file.header;
  return {
    directLine: directLine ?? null,
    heartbeat: heartbeat ?? null,
    manageReports: manageReports ?? null,
    launchGoals: launchGoals ?? false,
  };
}

function withHierarchy(file: AgentFile, input: AgentHierarchy): AgentFile {
  const {
    // Its place now belongs to its seat (D-131).
    reportsTo: _r,
    directLine: _d,
    heartbeat: _h,
    manageReports: _m,
    launchGoals: _l,
    ...rest
  } = file.header;
  return {
    ...file,
    header: {
      ...rest,
      ...(input.directLine && { directLine: input.directLine }),
      ...(input.heartbeat && { heartbeat: input.heartbeat }),
      ...(input.manageReports && { manageReports: input.manageReports }),
      ...(input.launchGoals && { launchGoals: true as const }),
    },
  };
}

function followHeartbeat(
  db: Database,
  target: { workspaceId: string; memberId: string },
  heartbeat: AgentHierarchy["heartbeat"],
) {
  removeSchedules(db, { kind: "heartbeat", refId: target.memberId });
  if (!heartbeat) return;
  const timezone =
    db
      .select({ timezone: workspace.timezone })
      .from(workspace)
      .where(eq(workspace.id, target.workspaceId))
      .get()?.timezone ?? "UTC";
  setHeartbeatSchedule(db, {
    workspaceId: target.workspaceId,
    agentMemberId: target.memberId,
    heartbeat,
    timezone,
    now: new Date(),
  });
}

/** A human sets where an agent stands: its chief, direct line, rhythm, reports. */
export function hierarchyRoutes(db: Database) {
  return new Hono<SessionEnv>()
    .get("/agents/:id/hierarchy", async (context) => {
      const target = agentOf(db, context.var.userId, context.req.param("id"));
      return context.json(view(await readAgentFile(target.filePath)));
    })
    .put(
      "/agents/:id/hierarchy",
      jsonBody(agentHierarchySchema),
      async (context) => {
        const target = agentOf(db, context.var.userId, context.req.param("id"));
        const input = context.req.valid("json");
        const file = await readAgentFile(target.filePath);
        if (
          input.directLine &&
          !humanNamed(db, target.workspaceId, input.directLine)?.userId
        ) {
          throw refuse(input.directLine);
        }
        const next = withHierarchy(file, input);
        await writeAgentFile(target.filePath, next);
        followHeartbeat(db, target, input.heartbeat);
        return context.json(view(next));
      },
    );
}
