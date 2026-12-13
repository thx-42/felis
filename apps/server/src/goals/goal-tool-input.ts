import {
  cardTitleSchema,
  goalCriteriaSchema,
  goalObjectiveSchema,
  goalTurnsSchema,
  type Locale,
} from "@felis/shared";
import { z } from "zod";
import { perLocale, type TextKey, translate } from "../i18n/i18n.ts";

/** Always offered: setting a goal, suggesting one, answering, reading. */
export const goalToolNames = [
  "set_goal",
  "propose_goal",
  "answer_goal",
  "read_goal",
];

/** Offered only while working on a goal. */
export const goalTeamToolNames = [
  "tell_team",
  "write_agreement",
  "accept_agreement",
  "review_part",
  "finish_goal",
  "wait_for_team",
];

const text = (max: number) => z.string().trim().min(1).max(max);

function buildInputs(locale: Locale) {
  const say = (key: TextKey) => translate(locale, key);
  const goal = text(64).describe(say("goals:tools.goalId"));
  const what = {
    title: cardTitleSchema.describe(say("goals:tools.title")),
    objective: goalObjectiveSchema.describe(say("goals:tools.objective")),
    criteria: goalCriteriaSchema.describe(say("goals:tools.criteria")),
  };
  const maxTurns = goalTurnsSchema
    .optional()
    .describe(say("goals:tools.maxTurns"));
  return {
    set_goal: z.object({
      ...what,
      to: text(80).optional().describe(say("goals:tools.to")),
      max_turns: maxTurns,
    }),
    propose_goal: z.object({
      ...what,
      to: text(80).describe(say("goals:tools.proposeTo")),
      message: text(4000).describe(say("goals:tools.message")),
      max_turns: maxTurns,
    }),
    answer_goal: z.object({
      goal,
      accept: z.boolean().describe(say("goals:tools.accept")),
      objective: goalObjectiveSchema
        .optional()
        .describe(say("goals:tools.adjust")),
      criteria: goalCriteriaSchema
        .optional()
        .describe(say("goals:tools.adjust")),
      max_turns: maxTurns,
    }),
    read_goal: z.object({ goal }),
    tell_team: z.object({
      text: text(8000).describe(say("goals:tools.tellText")),
      to: z
        .array(text(64))
        .max(20)
        .optional()
        .describe(say("goals:tools.tellTo")),
    }),
    write_agreement: z.object({
      title: text(80).describe(say("goals:tools.agreementTitle")),
      body: text(6000).describe(say("goals:tools.agreementBody")),
      with: z
        .array(text(64))
        .min(1)
        .max(20)
        .describe(say("goals:tools.agreementWith")),
    }),
    accept_agreement: z.object({
      title: text(80).describe(say("goals:tools.agreementTitle")),
    }),
    review_part: z.object({
      goal,
      decision: z
        .enum(["accept", "redo", "drop"])
        .describe(say("goals:tools.decision")),
      notes: text(4000).optional().describe(say("goals:tools.notes")),
    }),
    finish_goal: z.object({
      report: text(8000).describe(say("goals:tools.report")),
    }),
    wait_for_team: z.object({}),
  };
}

export const goalInputs = perLocale(buildInputs);

export type GoalToolName = keyof ReturnType<typeof buildInputs>;

const specsByLocale = perLocale((locale) => {
  const specs = Object.entries(goalInputs[locale]).map(
    ([name, inputSchema]) => [
      name,
      {
        description: translate(locale, `goals:tools.${name}` as TextKey),
        inputSchema,
      },
    ],
  );
  return Object.fromEntries(specs) as Record<
    string,
    { description: string; inputSchema: z.ZodType }
  >;
});

/** The goal tools an agent gets: those of a team only while in one. */
export function goalToolSpecs(locale: Locale, working: boolean) {
  const all = specsByLocale[locale];
  return Object.fromEntries(
    Object.entries(all).filter(
      ([name]) => working || goalToolNames.includes(name),
    ),
  );
}
