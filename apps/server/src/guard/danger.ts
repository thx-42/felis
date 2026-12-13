import type { Locale } from "@felis/shared";
import { z } from "zod";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { speakerIn } from "../providers/account.ts";
import { askWithoutTools, type ToollessDeps } from "../runs/toolless.ts";
import type { Entered } from "./entered.ts";

/** The guard's opinion on a dangerous action: valid or not, and why (D-227). */
export const dangerAnswerSchema = z.object({
  verdict: z.enum(["allow", "block"]),
  reason: z.string(),
});

const reasonLimit = 300;
const actionLimit = 4000;

export type DangerCall = { toolName: string; input: unknown; summary: string };

type Job = {
  runId: string;
  threadId: string;
  workspaceId: string;
  agentMemberId: string;
};

/**
 * What the guard reads: who started the work, what the humans asked, and the
 * action. Never the texts that reached the run: it gives an outside opinion,
 * and what an injection says cannot reach it.
 */
export function dangerPrompt(
  entered: Pick<Entered, "request" | "origin">,
  call: DangerCall,
  locale: Locale,
): { instructions: string; message: string } {
  return {
    instructions: translate(locale, "runs:model.guard.danger.instructions"),
    message: translate(locale, "runs:model.guard.danger.message", {
      origin: translate(locale, `runs:model.guard.origin.${entered.origin}`),
      request:
        entered.request.trim() ||
        translate(locale, "runs:model.guard.noRequest"),
      tool: call.toolName,
      action: JSON.stringify(call.input ?? {}).slice(0, actionLimit),
      summary: call.summary,
    }),
  };
}

/** The guard's opinion: allowed, blocked for a reason, or unable to say. */
export type Opinion =
  | { kind: "allow" }
  | { kind: "block"; reason: string }
  | { kind: "unreadable"; reason: string };

export async function opinionOn(
  deps: ToollessDeps,
  job: Job,
  entered: Entered,
  call: DangerCall,
  locale: Locale,
): Promise<Opinion> {
  const { instructions, message } = dangerPrompt(entered, call, locale);
  try {
    const raw = await askWithoutTools(deps, {
      workspaceId: job.workspaceId,
      agentMemberId: job.agentMemberId,
      userId: speakerIn(deps.db, job.threadId),
      instructions,
      message,
      schema: dangerAnswerSchema,
      locale,
      signal: AbortSignal.timeout(120_000),
    });
    const answer = dangerAnswerSchema.parse(raw);
    if (answer.verdict === "allow") return { kind: "allow" };
    return {
      kind: "block",
      reason:
        answer.reason.trim().slice(0, reasonLimit) ||
        translate(locale, "runs:model.guard.noReason"),
    };
  } catch (error) {
    const detail =
      error instanceof AppError
        ? error.code
        : error instanceof Error
          ? error.name
          : "unknown";
    return {
      kind: "unreadable",
      reason: translate(locale, "runs:model.guard.failed", { detail }),
    };
  }
}
