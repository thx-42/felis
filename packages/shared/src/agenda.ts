import { z } from "zod";

export const eventRepeatSchema = z.enum([
  "none",
  "daily",
  "weekdays",
  "weekly",
  "monthly",
]);

/** The colours an event may wear, among the hues the app already uses. */
export const eventColors = [275, 305, 345, 20, 50, 75, 140, 200] as const;

export const eventColorSchema = z.union([
  z.literal(275),
  z.literal(305),
  z.literal(345),
  z.literal(20),
  z.literal(50),
  z.literal(75),
  z.literal(140),
  z.literal(200),
]);

export const eventReminderSchema = z.enum(["none", "min10", "hour1", "day1"]);

/** How long before an event starts each reminder rings, in milliseconds. */
export const eventReminderOffsets: Record<EventReminder, number> = {
  none: 0,
  min10: 10 * 60_000,
  hour1: 60 * 60_000,
  day1: 24 * 60 * 60_000,
};

/**
 * One thing in the agenda: from your calendar (`event`), planned (a routine, a
 * visit, a reminder, an event written here) or done (a run).
 */
export const agendaItemSchema = z.object({
  kind: z.enum(["routine", "heartbeat", "reminder", "run", "event", "planned"]),
  title: z.string(),
  start: z.iso.datetime(),
  end: z.iso.datetime().nullable(),
  /** The workflow, agent member or thread it is about, for a link. */
  ref: z.string().nullable(),
  /** A run's outcome. */
  status: z.string().nullable(),
  /** Repeats folded into this one, from `start` to `end` (D-134); 1 for a single item. */
  count: z.int().positive().default(1),
  /** The repeats of a folded item, hour by hour: where the time grid draws them. */
  hours: z
    .array(z.object({ start: z.iso.datetime(), count: z.int().positive() }))
    .optional(),
  /** A written event's chosen hue, when it has one. */
  color: eventColorSchema.nullable().optional(),
  /** Where a written event takes place, or the link it points to. */
  location: z.string().nullable().optional(),
});

export const agendaSchema = z.object({ items: z.array(agendaItemSchema) });

export const agendaQuerySchema = z.object({
  from: z.iso.datetime(),
  to: z.iso.datetime(),
});

export type AgendaItem = z.infer<typeof agendaItemSchema>;

const eventFields = {
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(4000),
  start: z.iso.datetime(),
  end: z.iso.datetime(),
  repeat: eventRepeatSchema,
  /** The agent member the description is asked of when the event starts. */
  agentMemberId: z.string().min(1),
};

const eventOptionalFields = {
  /** Its hue among the app's colours; null or absent keeps the default one. */
  color: eventColorSchema.nullable().optional(),
  /** When to warn the humans before it starts; none by default. */
  reminder: eventReminderSchema.optional(),
  /** An address or a link, shown with the event; absent when not written. */
  location: z.string().trim().max(500).optional(),
  /** Members invited besides the author. */
  participants: z.array(z.string().min(1)).max(50).optional(),
};

const endsAfterStart = (event: { start: string; end: string }) =>
  Date.parse(event.end) > Date.parse(event.start);

/** An event a human writes in the agenda. */
export const eventInputSchema = z
  .strictObject({ ...eventFields, ...eventOptionalFields })
  .refine(endsAfterStart, { path: ["end"] });

export const plannedEventSchema = z.object({
  ...eventFields,
  ...eventOptionalFields,
  location: z.string().nullable(),
  participants: z.array(z.string()),
  id: z.string(),
  /** Only its author may change it: the agent is asked in their name. */
  mine: z.boolean(),
});

export const plannedEventsSchema = z.object({
  events: z.array(plannedEventSchema),
});

export type EventRepeat = z.infer<typeof eventRepeatSchema>;
export type EventColor = z.infer<typeof eventColorSchema>;
export type EventReminder = z.infer<typeof eventReminderSchema>;
export type EventInput = z.infer<typeof eventInputSchema>;
export type PlannedEvent = z.infer<typeof plannedEventSchema>;
