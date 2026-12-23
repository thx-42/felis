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
  /** Dollars a calendar month, for the accounts billed by use; null: no cap. */
  spendCap: z.number().positive().max(100_000).nullable().default(null),
  /** Tells those who keep the accounts, at 80 % of that cap. */
  warnSpend: z.boolean().default(true),
  /** Tells them when a full account hands over to the next. */
  warnSwitch: z.boolean().default(true),
  /** How many times agents may wake each other before a human speaks; null: no limit. */
  agentTurns: z.int().min(1).max(100).nullable().default(4),
  /** How many sub-agents one agent may run at once. */
  subAgents: z.int().min(1).max(8).default(4),
  /** Stops an agent that makes the same call over and over. */
  cutLoops: z.boolean().default(true),
  /** How the interfaces agents draw look here. */
  uiStyle: z.enum(["felis", "compact", "contrast"]).default("felis"),
  /** Sends back to the agent an interface that breaks a rule felis can measure. */
  checkUi: z.boolean().default(true),
  /** Lets agents write a whole page when the components are not enough. */
  freePages: z.boolean().default(true),
  /** What a design follows: the house style below, the project's own look, or nothing. */
  designFollows: z.enum(["house", "project", "none"]).default("none"),
  houseStyle: z.string().trim().max(2000).default(""),
});

export const aiSettingsViewSchema = z.object({
  settings: aiSettingsSchema,
  /** Tokens used this month, by agent id. */
  usedByAgent: z.record(z.string(), z.int().nonnegative()),
  /** What the accounts billed by use cost this month, in dollars. */
  spent: z.number().nonnegative(),
  canEdit: z.boolean(),
});

export type ModelChoice = z.infer<typeof modelChoiceSchema>;
export type AiSettings = z.infer<typeof aiSettingsSchema>;
export type AiSettingsView = z.infer<typeof aiSettingsViewSchema>;
