import {
  eventColorSchema,
  eventInputSchema,
  eventReminderSchema,
  type PlannedEvent,
  plannedEventsSchema,
} from "@felis/shared";
import { Hono } from "hono";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import {
  createEvent,
  deleteEvent,
  eventsOf,
  findEvent,
  updateEvent,
} from "../proactive/planned-events.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

function listOf(db: Database, workspaceId: string, readerId: string) {
  const events: PlannedEvent[] = eventsOf(db, workspaceId).map((row) => ({
    id: row.id,
    title: row.title,
    description: row.description,
    location: row.location ?? null,
    participants: row.participants ?? [],
    start: row.startsAt.toISOString(),
    end: row.endsAt.toISOString(),
    repeat: row.repeat,
    color: eventColorSchema.nullable().parse(row.colorHue),
    reminder: eventReminderSchema.parse(row.reminder ?? "none"),
    agentMemberId: row.agentMemberId,
    mine: row.createdByMemberId === readerId,
  }));
  return plannedEventsSchema.parse({ events });
}

/** The event, for its author alone: the agent is asked in their name. */
function ownEvent(db: Database, userId: string, id: string) {
  const row = findEvent(db, id);
  if (!row) throw new AppError("NOT_FOUND", "api:errors.notFound");
  const reader = requireMember(db, userId, row.workspaceId);
  if (reader.id !== row.createdByMemberId) {
    throw new AppError("NOT_FOUND", "api:errors.notFound");
  }
  return { row, reader };
}

/** The events humans write in the agenda. */
export function eventRoutes(db: Database) {
  return new Hono<SessionEnv>()
    .get("/workspaces/:ws/planned-events", (context) => {
      const workspaceId = context.req.param("ws");
      const reader = requireMember(db, context.var.userId, workspaceId);
      return context.json(listOf(db, workspaceId, reader.id));
    })
    .post(
      "/workspaces/:ws/planned-events",
      jsonBody(eventInputSchema),
      (context) => {
        const workspaceId = context.req.param("ws") ?? "";
        const reader = requireMember(db, context.var.userId, workspaceId);
        createEvent(
          db,
          { workspaceId, memberId: reader.id },
          context.req.valid("json"),
        );
        return context.json(listOf(db, workspaceId, reader.id), 201);
      },
    )
    .put("/planned-events/:id", jsonBody(eventInputSchema), (context) => {
      const id = context.req.param("id") ?? "";
      const { row, reader } = ownEvent(db, context.var.userId, id);
      updateEvent(db, row, context.req.valid("json"));
      return context.json(listOf(db, row.workspaceId, reader.id));
    })
    .delete("/planned-events/:id", (context) => {
      const id = context.req.param("id");
      const { row, reader } = ownEvent(db, context.var.userId, id);
      deleteEvent(db, row.id);
      return context.json(listOf(db, row.workspaceId, reader.id));
    });
}
