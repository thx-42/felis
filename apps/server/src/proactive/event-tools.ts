import { eventInputSchema, type Locale } from "@felis/shared";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { z } from "zod";
import { type ActivityWhere, recordAgentChange } from "../activity/record.ts";
import type { Database } from "../db/database.ts";
import { member, message } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { type AgentAction, authorize } from "../permissions/authorize.ts";
import { refusalText } from "../permissions/requester.ts";
import { planningIn } from "../runs/plan.ts";
import {
  createEvent,
  deleteEvent,
  eventsOf,
  findEvent,
} from "./planned-events.ts";

export const eventToolNames = ["list_events", "create_event", "delete_event"];

type Where = ActivityWhere & { threadId: string };
type Ready = Where & { locale: Locale };
type Answer = { text: string; failed: boolean };

export const listEventsInput = z.object({});

/** The five fields a human writes, with descriptions for the model. */
export function createEventInputFor(locale: Locale) {
  const fields = eventInputSchema.shape;
  return z.strictObject({
    title: fields.title.describe(translate(locale, "runs:tools.eventTitle")),
    description: fields.description.describe(
      translate(locale, "runs:tools.eventDescription"),
    ),
    start: fields.start.describe(translate(locale, "runs:tools.eventStart")),
    end: fields.end.describe(translate(locale, "runs:tools.eventEnd")),
    repeat: fields.repeat.describe(translate(locale, "runs:tools.eventRepeat")),
    location: fields.location.describe(
      translate(locale, "runs:tools.eventLocation"),
    ),
  });
}

export function deleteEventInputFor(locale: Locale) {
  return z.object({
    id: z
      .string()
      .min(1)
      .max(64)
      .describe(translate(locale, "runs:tools.eventId")),
  });
}

/** The three tools of the agenda, described for the model. */
export function eventToolSpecs(locale: Locale) {
  return {
    list_events: {
      description: translate(locale, "runs:tools.listEvents"),
      inputSchema: listEventsInput,
    },
    create_event: {
      description: translate(locale, "runs:tools.createEvent"),
      inputSchema: createEventInputFor(locale),
    },
    delete_event: {
      description: translate(locale, "runs:tools.deleteEvent"),
      inputSchema: deleteEventInputFor(locale),
    },
  };
}

/** The human who last wrote in the thread: the event is written in their name. */
function lastHuman(db: Database, threadId: string): string | undefined {
  return db
    .select({ id: member.id })
    .from(message)
    .innerJoin(member, eq(member.id, message.authorMemberId))
    .where(and(eq(message.threadId, threadId), isNotNull(member.userId)))
    .orderBy(desc(message.createdAt), desc(message.id))
    .get()?.id;
}

function authorOf(where: Ready): string {
  const by = lastHuman(where.db, where.threadId);
  if (!by) throw new AppError("NO_HUMAN", "runs:model.event.noHuman");
  return by;
}

function list(where: Ready): Answer {
  const now = new Date();
  const events = eventsOf(where.db, where.workspaceId)
    .filter((row) => row.repeat !== "none" || row.startsAt > now)
    .map((row) => ({
      id: row.id,
      title: row.title,
      start: row.startsAt.toISOString(),
      end: row.endsAt.toISOString(),
      repeat: row.repeat,
      location: row.location ?? null,
    }));
  return { text: JSON.stringify({ events }, null, 1), failed: false };
}

function create(where: Ready, raw: unknown): Answer {
  const by = authorOf(where);
  const input = createEventInputFor(where.locale).safeParse(raw);
  if (!input.success) {
    return {
      text: translate(where.locale, "runs:model.event.invalid", {
        issues: z.prettifyError(input.error),
      }),
      failed: true,
    };
  }
  // The agent creates it in its own name: it is woken when the event starts.
  const event = eventInputSchema.safeParse({
    ...input.data,
    agentMemberId: where.agentMemberId,
  });
  if (!event.success) {
    return {
      text: translate(where.locale, "runs:model.event.invalid", {
        issues: z.prettifyError(event.error),
      }),
      failed: true,
    };
  }
  const id = createEvent(
    where.db,
    { workspaceId: where.workspaceId, memberId: by },
    event.data,
  );
  recordAgentChange(where, {
    kind: "calendar",
    objectType: "event",
    objectId: id,
    summaryKey: "calendarCreated",
    summaryParams: { title: event.data.title },
    after: input.data,
  });
  return {
    text: translate(where.locale, "runs:model.event.created", {
      title: event.data.title,
    }),
    failed: false,
  };
}

function remove(where: Ready, raw: unknown): Answer {
  const by = authorOf(where);
  const { id } = deleteEventInputFor(where.locale).parse(raw);
  const row = findEvent(where.db, id);
  if (!row || row.workspaceId !== where.workspaceId) {
    throw new AppError("NOT_FOUND", "runs:model.event.notFound", {
      params: { id },
    });
  }
  if (row.createdByMemberId !== by) {
    throw new AppError("FORBIDDEN", "runs:model.event.notYours");
  }
  deleteEvent(where.db, row.id);
  recordAgentChange(where, {
    kind: "calendar",
    objectType: "event",
    objectId: row.id,
    summaryKey: "calendarDeleted",
    summaryParams: { title: row.title },
    before: {
      title: row.title,
      description: row.description,
      location: row.location ?? null,
      start: row.startsAt.toISOString(),
      end: row.endsAt.toISOString(),
      repeat: row.repeat,
    },
  });
  return {
    text: translate(where.locale, "runs:model.event.deleted", {
      title: row.title,
    }),
    failed: false,
  };
}

const actions: Record<string, AgentAction> = {
  list_events: "event.read",
  create_event: "event.create",
  delete_event: "event.delete",
};

const handlers: Record<string, (where: Ready, raw: unknown) => Answer> = {
  list_events: list,
  create_event: create,
  delete_event: remove,
};

/** The agenda's events, read or written in the name of the thread's human. */
export function eventTool(where: Where, name: string, input: unknown): Answer {
  const locale = workspaceLocale(where.db, where.workspaceId);
  const action = actions[name];
  const handler = handlers[name];
  const verdict = authorize({
    actorMemberId: where.agentMemberId,
    targetMemberId: where.agentMemberId,
    action: action ?? "event.read",
    planning: planningIn(where.db, where.threadId),
  });
  if (verdict !== "allow" || !action || !handler) {
    return {
      text: refusalText(locale, { action: action ?? "event.read" }),
      failed: true,
    };
  }
  try {
    return handler({ ...where, locale }, input);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return {
        text: translate(locale, "runs:model.event.invalid", {
          issues: z.prettifyError(error),
        }),
        failed: true,
      };
    }
    if (!(error instanceof AppError)) throw error;
    return { text: error.messageIn(locale), failed: true };
  }
}
