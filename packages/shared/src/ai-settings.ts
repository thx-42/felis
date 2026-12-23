import { z } from "zod";
import { fixedEffortSchema } from "./agent.ts";

/** An account of the space, by the name agents use, and one of its models. */
export const modelChoiceSchema = z.strictObject({
  provider: z.string().min(1).max(64),
  model: z.string().min(1).max(200),
});

/** How a space spends its accounts: what every agent follows. */
export const aiSettingsSchema = z.strictObject({
  /** Who answers, in this order, when an agent's own account is full; empty: it waits. */
  relay: z.array(modelChoiceSchema).max(8).default([]),
  /** What a new agent starts with. */
  defaultModel: modelChoiceSchema.nullable().default(null),
  defaultEffort: fixedEffortSchema.nullable().default(null),
  /** Titles and summaries; null: the agent's own model. */
  smallTasks: modelChoiceSchema.nullable().default(null),
  /** The models left out of the menus. */
  hiddenModels: z.array(modelChoiceSchema).max(500).default([]),
  /** Tokens a calendar month, by agent id; an agent left out is free. */
  agentCaps: z.record(z.string(), z.int().positive()).default({}),
});

export const aiSettingsViewSchema = z.object({
  settings: aiSettingsSchema,
  /** Tokens used this month, by agent id. */
  usedByAgent: z.record(z.string(), z.int().nonnegative()),
  canEdit: z.boolean(),
});

export type ModelChoice = z.infer<typeof modelChoiceSchema>;
export type AiSettings = z.infer<typeof aiSettingsSchema>;
export type AiSettingsView = z.infer<typeof aiSettingsViewSchema>;
