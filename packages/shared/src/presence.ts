import { z } from "zod";

/** What a human picks for themselves, as on Discord. */
export const presenceChoiceSchema = z.enum([
  "online",
  "idle",
  "dnd",
  "invisible",
]);

/**
 * What others see. `working`, `computing` and `waiting` are an agent's only:
 * it answers, uses a computer, or waits for a human or for a computer.
 */
export const memberStatusSchema = z.enum([
  "online",
  "idle",
  "dnd",
  "offline",
  "working",
  "computing",
  "waiting",
  "reviewing",
]);

/** An open page saying it is there, and whether its human touched it. */
export const presenceBeatSchema = z.strictObject({ active: z.boolean() });

export const presenceChangeSchema = z.strictObject({
  choice: presenceChoiceSchema,
});

export const myPresenceSchema = z.object({
  choice: presenceChoiceSchema,
  status: memberStatusSchema,
});

/** Member id → status, for every member of a workspace. */
export const statusesSchema = z.object({
  statuses: z.record(z.string(), memberStatusSchema),
});

export type PresenceChoice = z.infer<typeof presenceChoiceSchema>;
export type MemberStatus = z.infer<typeof memberStatusSchema>;
export type MyPresence = z.infer<typeof myPresenceSchema>;
export type Statuses = z.infer<typeof statusesSchema>;
