import type { ArtifactSummary } from "@felis/shared";
import { z } from "zod";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { askWithoutTools, type ToollessDeps } from "../runs/toolless.ts";

export const askBodySchema = z.strictObject({
  prompt: z.string().trim().min(1).max(20_000),
});

const answerSchema = z.object({ answer: z.string() });

/**
 * `felis.ask` (D-124): an app's question, put by a signed-in member, read
 * by the model of the agent that made the app, on its provider, without any
 * tool. The answer goes back to the page as it is.
 */
export async function askForArtifact(
  deps: ToollessDeps,
  found: ArtifactSummary,
  prompt: string,
  signal: AbortSignal,
  userId: string | undefined,
): Promise<string> {
  if (found.authorMemberId === null) {
    throw new AppError("NOT_FOUND", "artifacts:errors.agentGone");
  }
  const locale = workspaceLocale(deps.db, found.workspaceId);
  const raw = await askWithoutTools(deps, {
    workspaceId: found.workspaceId,
    agentMemberId: found.authorMemberId,
    userId,
    instructions: translate(locale, "artifacts:model.askInstructions", {
      title: found.title,
    }),
    message: prompt,
    schema: answerSchema,
    locale,
    signal: AbortSignal.any([signal, AbortSignal.timeout(120_000)]),
  });
  return answerSchema.parse(raw).answer;
}
