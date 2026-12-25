import { z } from "zod";
import { fixedEffortSchema } from "./agent.ts";
import { cardAssigneeSchema, cardTitleSchema } from "./board.ts";
import {
  goalPauseSchema,
  goalStatusSchema,
  goalSummarySchema,
} from "./goal-state.ts";

/**
 * A goal (D-232): an objective, criteria that say when it is reached, someone
 * in charge, and a number of turns it may take.
 */

export const goalObjectiveSchema = z.string().trim().min(1).max(4000);
export const goalCriterionTextSchema = z.string().trim().min(1).max(300);
export const goalCriteriaSchema = z
  .array(goalCriterionTextSchema)
  .min(1)
  .max(8);
export const goalTurnsSchema = z.int().min(1).max(500);
export const defaultGoalTurns = 40;

export const goalCriterionSchema = z.object({
  id: z.string(),
  text: z.string(),
  met: z.boolean(),
  /** What the check found, when it was not met. */
  note: z.string().nullable(),
});

/** One agent's share: the goal itself, or a part its chief handed out. */
export const goalPartSchema = z.object({
  id: z.string(),
  parentId: z.string().nullable(),
  title: z.string(),
  objective: z.string(),
  criteria: z.array(goalCriterionSchema),
  memberId: z.string(),
  status: goalStatusSchema,
  working: z.boolean(),
  /** The conversation where it waits for a human, and whether it is the viewer. */
  asks: z.object({ threadId: z.string(), mine: z.boolean() }).nullable(),
  report: z.string().nullable(),
  /** The conversation it works in, turn by turn; null when the viewer may not read it. */
  workThreadId: z.string().nullable(),
});

export const goalMessageSchema = z.object({
  id: z.string(),
  memberId: z.string(),
  body: z.string(),
  at: z.iso.datetime(),
});

/** What the agents of a goal settled together. */
export const goalAgreementSchema = z.object({
  id: z.string(),
  title: z.string(),
  body: z.string(),
  byMemberId: z.string(),
  /** The chief or a human settled it: nobody else has to accept. */
  decided: z.boolean(),
  /** Who settled it when it was decided. */
  decidedByMemberId: z.string().nullable(),
  parties: z.array(z.object({ memberId: z.string(), accepted: z.boolean() })),
});

/** Another goal, by its name. */
export const goalLinkSchema = z.object({ id: z.string(), title: z.string() });

export const goalDetailSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  cardId: z.string().nullable(),
  groupId: z.string().nullable(),
  createdByMemberId: z.string(),
  /**
   * The agent the viewer may let launch its goals without asking: the one that
   * set this goal. Null when there is nobody to trust, or it is not theirs.
   */
  trustMemberId: z.string().nullable(),
  paused: goalPauseSchema.nullable(),
  error: z.string().nullable(),
  turnsUsed: z.int(),
  maxTurns: z.int(),
  /** Reasoning effort of its agents; null keeps each agent's own. */
  effort: fixedEffortSchema.nullable(),
  /** The goal itself first, then its parts in the order they were given. */
  parts: z.array(goalPartSchema).min(1),
  messages: z.array(goalMessageSchema),
  agreements: z.array(goalAgreementSchema),
  /** The viewer may launch, change, pause and stop it. */
  mayManage: z.boolean(),
  /** The viewer may decide an agreement for the ones still missing. */
  mayDecide: z.boolean(),
  /** The goal whose result it goes on from. */
  after: goalLinkSchema.nullable(),
  /** The goals that go on from its result. */
  next: z.array(goalLinkSchema),
});

/** A goal on the Goals page (D-233). */
export const goalListItemSchema = goalSummarySchema.extend({
  title: z.string(),
  criteria: z.object({ met: z.int(), total: z.int() }),
  /** It waits for the viewer: an answer, an accord, or more turns. */
  needsYou: z.boolean(),
  /** The conversations where the viewer is asked something. */
  asking: z.array(z.object({ threadId: z.string(), memberId: z.string() })),
  /** Who works now, and with which tool; null when thinking. */
  doing: z.array(
    z.object({ memberId: z.string(), doing: z.string().nullable() }),
  ),
  mayManage: z.boolean(),
  endedAt: z.iso.datetime().nullable(),
});

export const goalListSchema = z.object({ goals: z.array(goalListItemSchema) });

/** A card under a message: the goal as it was proposed, read live by its id. */
export const goalCardSchema = z.object({
  kind: z.literal("goal"),
  goalId: z.string().min(1).max(64),
  title: z.string(),
  objective: z.string(),
  criteria: z.array(z.string()),
});

const goalFields = {
  title: cardTitleSchema,
  objective: goalObjectiveSchema,
  criteria: goalCriteriaSchema,
  maxTurns: goalTurnsSchema,
  /** How hard its agents think at each turn; null: as each one usually does. */
  effort: fixedEffortSchema.nullable().optional(),
  /** An agent, or a group whose chief takes it on. */
  assignee: cardAssigneeSchema,
};

/** A human makes a goal, of a card or of nothing, and launches it. */
export const createGoalSchema = z.strictObject({
  cardId: z.string().min(1).optional(),
  /** The reached goal whose result it goes on from. */
  after: z.string().min(1).optional(),
  ...goalFields,
});

export const updateGoalSchema = z.strictObject(goalFields).partial();

export const draftGoalSchema = z.strictObject({
  text: z.string().trim().min(1).max(8000),
  agentMemberId: z.string().min(1),
  after: z.string().min(1).optional(),
});

/** What the agent writes for a new goal: the request stays in its human's words. */
export const goalDraftSchema = z.object({
  criteria: goalCriteriaSchema,
});

export const launchGoalSchema = z.strictObject({
  /** From now on the agent that set it launches its goals without asking. */
  always: z.boolean().optional(),
});

export const resumeGoalSchema = z.strictObject({
  addTurns: goalTurnsSchema.optional(),
});

/** The parts of an agent go to another one, deleted (D-240) or not. */
export const handOverGoalSchema = z.strictObject({
  /** The member who had them. */
  from: z.string().min(1),
  assignee: cardAssigneeSchema,
});

export const goalWordSchema = z.strictObject({
  body: z.string().trim().min(1).max(8000),
});

export type GoalCriterion = z.infer<typeof goalCriterionSchema>;
export type GoalPart = z.infer<typeof goalPartSchema>;
export type DraftGoal = z.infer<typeof draftGoalSchema>;
export type GoalLink = z.infer<typeof goalLinkSchema>;
export type GoalMessage = z.infer<typeof goalMessageSchema>;
export type GoalAgreement = z.infer<typeof goalAgreementSchema>;
export type GoalDetail = z.infer<typeof goalDetailSchema>;
export type GoalListItem = z.infer<typeof goalListItemSchema>;
export type GoalCard = z.infer<typeof goalCardSchema>;
export type CreateGoal = z.infer<typeof createGoalSchema>;
export type UpdateGoal = z.infer<typeof updateGoalSchema>;
export type HandOverGoal = z.infer<typeof handOverGoalSchema>;
export type GoalDraft = z.infer<typeof goalDraftSchema>;
