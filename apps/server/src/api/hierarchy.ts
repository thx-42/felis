import {
  type AgentFile,
  type AgentHierarchy,
  type AgentHierarchyView,
  agentHierarchySchema,
} from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { readAgentFile } from "../agents/agent-store.ts";
import { changeAgentFile } from "../agents/change-agent-file.ts";
import type { Database } from "../db/database.ts";
import { handle, member, schedule } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { followHeartbeat } from "../proactive/follow-heartbeat.ts";
import { agentOf, agentToChange } from "./computer.ts";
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

/** When its last visit was; null before the first one. */
function lastWake(db: Database, memberId: string): string | null {
  const row = db
    .select({ at: schedule.lastAt })
    .from(schedule)
    .where(and(eq(schedule.kind, "heartbeat"), eq(schedule.refId, memberId)))
    .get();
  return row?.at?.toISOString() ?? null;
}

function view(
  db: Database,
  memberId: string,
  file: AgentFile,
): AgentHierarchyView {
  const { directLine, heartbeat, launchGoals } = file.header;
  return {
    directLine: directLine ?? null,
    heartbeat: heartbeat ?? null,
    launchGoals: launchGoals ?? false,
    lastWakeAt: lastWake(db, memberId),
  };
}

function withHierarchy(file: AgentFile, input: AgentHierarchy): AgentFile {
  const {
    // Its place now belongs to its seat (D-131).
    reportsTo: _r,
    directLine: _d,
    heartbeat: _h,
    launchGoals: _l,
    ...rest
  } = file.header;
  return {
    ...file,
    header: {
      ...rest,
      ...(input.directLine && { directLine: input.directLine }),
      ...(input.heartbeat && { heartbeat: input.heartbeat }),
      ...(input.launchGoals && { launchGoals: true as const }),
    },
  };
}

/** A human sets an agent's direct line, its rhythm and its goals. */
export function hierarchyRoutes(db: Database) {
  return new Hono<SessionEnv>()
    .get("/agents/:id/hierarchy", async (context) => {
      const target = agentOf(db, context.var.userId, context.req.param("id"));
      return context.json(
        view(db, target.memberId, await readAgentFile(target.filePath)),
      );
    })
    .put(
      "/agents/:id/hierarchy",
      jsonBody(agentHierarchySchema),
      async (context) => {
        const target = agentToChange(
          db,
          context.var.userId,
          context.req.param("id"),
        );
        const input = context.req.valid("json");
        if (
          input.directLine &&
          !humanNamed(db, target.workspaceId, input.directLine)?.userId
        ) {
          throw refuse(input.directLine);
        }
        const next = await changeAgentFile(target.filePath, (file) =>
          withHierarchy(file, input),
        );
        followHeartbeat(db, target, next.header);
        return context.json(view(db, target.memberId, next));
      },
    );
}
