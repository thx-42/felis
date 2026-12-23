import { z } from "zod";
import { agentAppearanceSchema } from "./appearance.ts";
import { idleReviewModeSchema, initiativeWhenSchema } from "./idle-review.ts";
import { agentMcpSchema } from "./mcp.ts";

export const handleSchema = z.string().regex(/^[a-z][a-z0-9_]{1,31}$/);

/** The agent's role, shown under its name: "Travel assistant". */
export const agentTitleSchema = z.string().trim().max(40);

/** What it does, in one line, shown on its profile. */
export const agentTaglineSchema = z
  .string()
  .trim()
  .max(120)
  .regex(/^[^\r\n]*$/, "must fit on one line");

/** Reasoning effort levels, lightest first. */
export const fixedEfforts = ["low", "medium", "high", "xhigh"] as const;
export const fixedEffortSchema = z.enum(fixedEfforts);
/** A fixed level, or chosen per step by felis up to `effortMax`. */
export const effortSchema = z.enum([...fixedEfforts, "auto"]);
export type FixedEffort = z.infer<typeof fixedEffortSchema>;
export type Effort = z.infer<typeof effortSchema>;

/** A provider the agent may hand a task to, and the model used there. */
export const agentDelegateSchema = z.strictObject({
  provider: z.string().min(1).max(64),
  model: z.string().min(1).max(200),
});

export const agentDelegatesSchema = z.array(agentDelegateSchema).max(16);

export const delegateSettingsSchema = z.strictObject({
  delegates: agentDelegatesSchema,
});

export type AgentDelegate = z.infer<typeof agentDelegateSchema>;

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "HH:MM");

/** A regular visit, between two times of the workspace's day. */
export const agentHeartbeatSchema = z.strictObject({
  everyMinutes: z.int().min(5).max(1440),
  from: clock.optional(),
  to: clock.optional(),
});

/** What a chief may do to its reports, and whether each needs a human's yes. */
export const manageReportsSchema = z.strictObject({
  approve: z.strictObject({
    create: z.boolean().default(true),
    update: z.boolean().default(true),
    delete: z.boolean().default(true),
  }),
});

export type AgentHeartbeat = z.infer<typeof agentHeartbeatSchema>;
export type ManageReports = z.infer<typeof manageReportsSchema>;

/** How much of an agent's own memory is always in its sight. */
export const memoryRoomSchema = z.enum(["small", "medium", "large"]);
export type MemoryRoom = z.infer<typeof memoryRoomSchema>;
/** What others see beside its name; what it is doing when `auto`. */
export const agentStatusSchema = z.enum(["auto", "online", "dnd"]);
export type AgentStatus = z.infer<typeof agentStatusSchema>;
export const statusNoteSchema = z.string().trim().max(80);

export const agentHeaderSchema = z.strictObject({
  handle: handleSchema,
  provider: z.string().min(1),
  model: z.string().min(1),
  /** Power zone: reasoning effort; the model's default when absent. */
  effort: effortSchema.optional(),
  /** Power zone: the most `auto` may spend. */
  effortMax: fixedEffortSchema.optional(),
  name: z.string().min(1).max(64),
  title: z.string().max(40).optional(),
  description: z.string().max(280),
  appearance: agentAppearanceSchema,
  /** Set until a human applies the agent's first profile. */
  nascent: z.literal(true).optional(),
  /** Power zone: the agent has its own computer. */
  computer: z.literal(true).optional(),
  /** Power zone: the computers it may use; all of them when absent. */
  computers: z.array(z.string().min(1).max(64)).max(50).optional(),
  /** Power zone: ask before each command and write; full access when absent. */
  access: z.literal("ask").optional(),
  /** Power zone: MCP servers given to the agent. */
  mcp: z.array(agentMcpSchema).max(64).optional(),
  /** Power zone: the providers temporary sub-agents may run on. */
  delegates: agentDelegatesSchema.optional(),
  /** Power zone: wakes on its own at this rhythm. */
  heartbeat: agentHeartbeatSchema.optional(),
  /** Power zone: reviews quiet threads when left idle; discreet when absent. */
  idleReview: idleReviewModeSchema.optional(),
  /** Power zone: when it takes the initiative. */
  initiativeWhen: initiativeWhenSchema.optional(),
  /** Power zone: nothing on its own between 9 pm and 7 am. */
  quietNights: z.literal(true).optional(),
  /** Power zone: medium when absent. */
  memoryRoom: memoryRoomSchema.optional(),
  /** Set by a human: the status shown, and a line beside it. */
  statusShown: agentStatusSchema.optional(),
  statusNote: statusNoteSchema.optional(),
  /** Power zone: the handle of the agent or human it answers to. */
  reportsTo: handleSchema.optional(),
  /** Power zone: a human it may reach directly when it is urgent. */
  directLine: handleSchema.optional(),
  /**
   * What its team now holds (D-244): read once at start-up, then taken out of
   * the file.
   */
  manageReports: manageReportsSchema.optional(),
  /** Power zone: it launches its goals without asking a human (D-232). */
  launchGoals: z.literal(true).optional(),
});

export const agentFileSchema = z.object({
  header: agentHeaderSchema,
  body: z.string().max(20000),
});

export type AgentHeader = z.infer<typeof agentHeaderSchema>;
export type AgentFile = z.infer<typeof agentFileSchema>;
