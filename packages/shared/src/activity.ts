import { z } from "zod";

/**
 * What a line of the activity log is about. Tool calls give `tool`, `command`
 * and `denied`; changes made inside felis give the others.
 */
export const activityKinds = [
  "tool",
  "command",
  "calendar",
  "library",
  "memory",
  "denied",
  /** A vote on an ask, its outcome, or its expiry (D-298). */
  "approval",
  /** People's cards: facts, notes, names, circles and merges (D-299). */
  "people",
  /** An e-mail sent from a workspace account (D-303). */
  "mail",
] as const;

export const activityKindSchema = z.enum(activityKinds);
export type ActivityKind = z.infer<typeof activityKindSchema>;

/** The periods the log can be narrowed to, counted back from now. */
export const activityPeriods = ["all", "day", "week", "month"] as const;
export const activityPeriodSchema = z.enum(activityPeriods);
export type ActivityPeriod = z.infer<typeof activityPeriodSchema>;

/**
 * What allowed the action: the agent's own powers (`rule`), a role of the
 * person it acted for (`role`), someone's yes (`approval`), or how sure the
 * agent was (`confidence`, 0 to 100).
 */
export const activityAllowedBySchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("rule") }),
  z.object({ type: z.literal("role"), roleId: z.string() }),
  z.object({ type: z.literal("approval"), memberId: z.string() }),
  z.object({ type: z.literal("confidence"), value: z.number() }),
]);
export type ActivityAllowedBy = z.infer<typeof activityAllowedBySchema>;

/** One line of the log, newest first. Secrets are already masked. */
export const activityItemSchema = z.object({
  /** `tool:<id>` for a tool call, `change:<id>` for a change in felis. */
  id: z.string(),
  at: z.string(),
  kind: activityKindSchema,
  /** The agent that acted; null when a human acted directly. */
  agentMemberId: z.string().nullable(),
  /** The human the agent acted for; null when nobody asked. */
  forMemberId: z.string().nullable(),
  /**
   * The sentence of the line: a key under `manage:activity.summary` and its
   * parameters (`tool`, `command`, `title`, `path`, `text`…).
   */
  summaryKey: z.string(),
  summaryParams: z.record(z.string(), z.string()),
  allowedBy: activityAllowedBySchema.nullable(),
  /** The object as it was and as it became; for a tool call, its input and result. */
  before: z.unknown().nullable(),
  after: z.unknown().nullable(),
});
export type ActivityItem = z.infer<typeof activityItemSchema>;

export const activityPageSchema = z.object({
  items: z.array(activityItemSchema),
  /** Pass it back as `cursor` for the next 50; null at the end. */
  next: z.string().nullable(),
});
export type ActivityPage = z.infer<typeof activityPageSchema>;

/** The filters of the log, as the query string carries them. */
export const activityQuerySchema = z.object({
  kind: activityKindSchema.optional(),
  agent: z.string().max(64).optional(),
  person: z.string().max(64).optional(),
  period: activityPeriodSchema.optional(),
  cursor: z.string().max(200).optional(),
});
export type ActivityQuery = z.infer<typeof activityQuerySchema>;

export const activityExportFormatSchema = z.enum(["csv", "json"]);
