import { type GoalDraft, goalDraftSchema } from "@felis/shared";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { askWithoutTools, type ToollessDeps } from "../runs/toolless.ts";

/** A title, an objective and criteria, from what a human wrote on a card. */
export async function draftGoal(
  deps: ToollessDeps,
  input: {
    workspaceId: string;
    agentMemberId: string;
    userId: string;
    text: string;
  },
): Promise<GoalDraft> {
  const locale = workspaceLocale(deps.db, input.workspaceId);
  return goalDraftSchema.parse(
    await askWithoutTools(deps, {
      workspaceId: input.workspaceId,
      agentMemberId: input.agentMemberId,
      userId: input.userId,
      instructions: translate(locale, "goals:model.draft"),
      message: input.text,
      schema: goalDraftSchema,
      locale,
      signal: AbortSignal.timeout(90_000),
    }),
  );
}
