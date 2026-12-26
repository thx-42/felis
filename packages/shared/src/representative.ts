import { z } from "zod";
import { agentAppearanceSchema } from "./appearance.ts";

/** What the agent does for its owner in one workspace; "none" leaves it alone. */
export const representLevelSchema = z.enum([
  "none",
  "report",
  "prepare",
  "answer",
]);

/** When it reads the workspaces again to report. */
export const reportRhythmSchema = z.enum(["morning", "twice", "live"]);

const placeSchema = z.object({
  workspaceId: z.string(),
  name: z.string(),
  icon: z.string(),
  color: z.string(),
  cat: agentAppearanceSchema.nullable(),
  avatarUrl: z.string().nullable(),
  level: representLevelSchema,
});

/** The agent that stands for the reader in their workspaces, as they set it. */
export const representativeSchema = z.object({
  /** Null while nobody represents them. */
  agentId: z.string().nullable(),
  rhythm: reportRhythmSchema,
  /** Tells them at once when someone needs them urgently. */
  alerts: z.boolean(),
  /** Answers the agents that wait on them. */
  answersAgents: z.boolean(),
  /** Says yes for them to an agent that asks to write a file. */
  accepts: z.boolean(),
  /** Works on the computers of the workspace it is in, not on its own. */
  computers: z.boolean(),
  places: z.array(placeSchema),
});

/** Who represents them and how often it reports; null stops it. */
export const setRepresentativeSchema = z.strictObject({
  agentId: z.string().min(1).nullable(),
  rhythm: reportRhythmSchema.optional(),
  alerts: z.boolean().optional(),
  answersAgents: z.boolean().optional(),
  accepts: z.boolean().optional(),
  computers: z.boolean().optional(),
});

export const setRepresentLevelSchema = z.strictObject({
  level: representLevelSchema,
});

export const reportItemStatusSchema = z.enum([
  /** Something that happened: nothing to do. */
  "news",
  /** Someone waits for the reader. */
  "asks",
  /** The reader answers themselves. */
  "mine",
  /** The reader sent the prepared reply. */
  "sent",
  /** The agent replied on its own. */
  "alone",
]);

export const reportItemSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  threadId: z.string(),
  /** The conversation's name. */
  place: z.string(),
  text: z.string(),
  status: reportItemStatusSchema,
  /** The reply ready to send, or the one that was. */
  reply: z.string().nullable(),
  at: z.iso.datetime(),
});

/** What the representative tells its owner, one part per workspace it follows. */
export const representReportSchema = z.object({
  agentId: z.string().nullable(),
  /** The workspace whose Today shows the report: the agent's home. */
  homeWorkspaceId: z.string().nullable(),
  spaces: z.array(
    placeSchema.extend({
      readAt: z.iso.datetime().nullable(),
      items: z.array(reportItemSchema),
    }),
  ),
});

export const representHistorySchema = z.object({
  items: z.array(reportItemSchema),
});

/** Sends the prepared reply, as the reader left it, or keeps the matter. */
export const decideReportItemSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("send"),
    text: z.string().trim().min(1).max(4000),
  }),
  z.strictObject({ action: z.literal("mine") }),
]);

export const askSpacesSchema = z.strictObject({
  question: z.string().trim().min(1).max(500),
});

export const spacesAnswerSchema = z.object({
  answer: z.string(),
  sources: z.array(
    z.object({
      workspaceId: z.string(),
      threadId: z.string(),
      place: z.string(),
    }),
  ),
});

export type RepresentLevel = z.infer<typeof representLevelSchema>;
export type ReportRhythm = z.infer<typeof reportRhythmSchema>;
export type Representative = z.infer<typeof representativeSchema>;
export type SetRepresentative = z.infer<typeof setRepresentativeSchema>;
export type ReportItem = z.infer<typeof reportItemSchema>;
export type RepresentReport = z.infer<typeof representReportSchema>;
export type DecideReportItem = z.infer<typeof decideReportItemSchema>;
export type SpacesAnswer = z.infer<typeof spacesAnswerSchema>;
