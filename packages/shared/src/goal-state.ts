import { z } from "zod";

export const goalStatuses = [
  /** An agent proposed it to another, which has not answered. */
  "proposed",
  /** A human has to launch it. */
  "approval",
  "active",
  /** Its agent waits for the others. */
  "waiting",
  /** Its agent says it is reached: another model is checking. */
  "checking",
  /** A part of a goal, handed back to whoever gave it. */
  "review",
  "done",
  "refused",
  "stopped",
] as const;

export const goalStatusSchema = z.enum(goalStatuses);

/** Why a launched goal does not go on by itself. */
export const goalPauses = ["human", "turns", "error"] as const;

export const goalPauseSchema = z.enum(goalPauses);

/** What a card of the board shows of its goal. */
export const goalSummarySchema = z.object({
  id: z.string(),
  status: goalStatusSchema,
  paused: goalPauseSchema.nullable(),
  asks: z.boolean(),
  turnsUsed: z.int(),
  maxTurns: z.int(),
  memberIds: z.array(z.string()),
});

export type GoalStatus = z.infer<typeof goalStatusSchema>;
export type GoalPause = z.infer<typeof goalPauseSchema>;
export type GoalSummary = z.infer<typeof goalSummarySchema>;
