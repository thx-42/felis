import {
  type AgentHeartbeat,
  agendaQuerySchema,
  agendaSchema,
} from "@felis/shared";
import { and, eq, inArray } from "drizzle-orm";
import { Hono } from "hono";
import { readAgentFile } from "../agents/agent-store.ts";
import type { Database } from "../db/database.ts";
import { agent, member, schedule } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { agendaItems } from "../proactive/agenda.ts";
import { visitsOf } from "../proactive/quiet-hours.ts";
import { requireMember, type SessionEnv } from "./session.ts";

/** The heartbeats of the workspace's agents that have one on the schedule. */
export async function heartbeats(db: Database, workspaceId: string) {
  const ids = db
    .select({ refId: schedule.refId })
    .from(schedule)
    .where(
      and(
        eq(schedule.workspaceId, workspaceId),
        eq(schedule.kind, "heartbeat"),
      ),
    )
    .all()
    .map((row) => row.refId);
  if (ids.length === 0) return new Map<string, AgentHeartbeat>();
  const rows = db
    .select({ id: member.id, filePath: agent.filePath })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(inArray(member.id, ids))
    .all();
  const files = await Promise.all(
    rows.map(
      async (row) =>
        [row.id, visitsOf((await readAgentFile(row.filePath)).header)] as const,
    ),
  );
  return new Map(
    files.flatMap(([id, beat]) => (beat ? [[id, beat] as const] : [])),
  );
}

/** The agenda between `from` and `to`: routines, visits, reminders, runs. */
export function agendaRoutes(db: Database) {
  return new Hono<SessionEnv>().get(
    "/workspaces/:ws/agenda",
    async (context) => {
      const workspaceId = context.req.param("ws");
      if (!workspaceId) throw new AppError("NOT_FOUND", "api:errors.notFound");
      const { userId } = context.var;
      const memberId = requireMember(db, userId, workspaceId).id;
      const query = agendaQuerySchema.safeParse(context.req.query());
      if (!query.success)
        throw new AppError("INVALID_REQUEST", "api:errors.agendaRange");
      const from = new Date(query.data.from);
      const to = new Date(query.data.to);
      if (to <= from || to.getTime() - from.getTime() > 62 * 86_400_000) {
        throw new AppError("INVALID_REQUEST", "api:errors.agendaRange");
      }
      const beats = await heartbeats(db, workspaceId);
      const items = agendaItems(
        db,
        workspaceId,
        { from, to },
        (id) => beats.get(id),
        { memberId, userId },
      );
      return context.json(agendaSchema.parse({ items }));
    },
  );
}
