import { type GoalDraft, goalDraftSchema } from "@felis/shared";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { askWithoutTools, type ToollessDeps } from "../runs/toolless.ts";

/** How to tell it is done, from what a human wants; their words are never rewritten. */
export async function draftGoal(
  deps: ToollessDeps,
  input: {
    workspaceId: string;
    agentMemberId: string;
    userId: string;
    text: string;
    /** The result it goes on from, already tagged. */
    result?: string | undefined;
  },
): Promise<GoalDraft> {
  const locale = workspaceLocale(deps.db, input.workspaceId);
  return goalDraftSchema.parse(
    await askWithoutTools(deps, {
      workspaceId: input.workspaceId,
      agentMemberId: input.agentMemberId,
      userId: input.userId,
      instructions: translate(locale, "goals:model.draft"),
      message: [input.text, input.result].filter(Boolean).join("\n\n"),
      schema: goalDraftSchema,
      locale,
      signal: AbortSignal.timeout(90_000),
    }),
  );
}
