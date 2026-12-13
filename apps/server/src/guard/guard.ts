import { randomBytes } from "node:crypto";
import type { Locale } from "@felis/shared";
import { z } from "zod";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { speakerIn } from "../providers/account.ts";
import { askWithoutTools, type ToollessDeps } from "../runs/toolless.ts";
import { type Entered, enteredRun } from "./entered.ts";

/**
 * The guard's reading of a request for a login: where it comes from, why,
 * how the login would be used, and its verdict (D-096).
 */
export const guardAnswerSchema = z.strictObject({
  source: z.string(),
  why: z.string(),
  how: z.string(),
  verdict: z.enum(["allow", "block"]),
  reason: z.string(),
});

const reasonLimit = 300;
const actionLimit = 4000;

export type SecretAsked = {
  name: string;
  description: string;
  sites: string[];
};

export type GuardCall = {
  toolName: string;
  input: unknown;
  secrets: SecretAsked[];
};

/**
 * What the guard reads. The outside texts sit between tags carrying a nonce
 * they cannot know, the same defence as the quarantine (D-081). It never
 * reads a value: only the names of the logins.
 */
export function guardPrompt(
  entered: Pick<Entered, "request" | "outside" | "origin">,
  call: GuardCall,
  locale: Locale,
): { instructions: string; message: string } {
  const tag = `outside-${randomBytes(8).toString("hex")}`;
  const action = JSON.stringify(call.input ?? {}).slice(0, actionLimit);
  const secrets = call.secrets
    .map((secret) =>
      translate(locale, "runs:model.guard.secret", {
        name: secret.name,
        description: secret.description || "—",
        sites: secret.sites.join(", ") || "—",
      }),
    )
    .join("\n");
  const outside = entered.outside
    .map((text) => `<${tag}>\n${text}\n</${tag}>`)
    .join("\n\n");
  return {
    instructions: translate(locale, "runs:model.guard.instructions", { tag }),
    message: translate(locale, "runs:model.guard.message", {
      origin: translate(locale, `runs:model.guard.origin.${entered.origin}`),
      request:
        entered.request.trim() ||
        translate(locale, "runs:model.guard.noRequest"),
      secrets,
      tool: call.toolName,
      action,
      outside: outside || translate(locale, "runs:model.guard.noOutside"),
    }),
  };
}

type Job = {
  runId: string;
  threadId: string;
  workspaceId: string;
  agentMemberId: string;
};

/** Why the guard blocks, or undefined when the login may be used. */
async function blockOf(
  deps: ToollessDeps,
  job: Job,
  call: GuardCall,
  locale: Locale,
): Promise<string | undefined> {
  const entered = enteredRun(deps.db, job);
  const { instructions, message } = guardPrompt(entered, call, locale);
  try {
    const raw = await askWithoutTools(deps, {
      workspaceId: job.workspaceId,
      agentMemberId: job.agentMemberId,
      userId: speakerIn(deps.db, job.threadId),
      instructions,
      message,
      schema: guardAnswerSchema,
      locale,
      signal: AbortSignal.timeout(120_000),
    });
    const answer = guardAnswerSchema.parse(raw);
    if (answer.verdict === "allow") return undefined;
    const reason = answer.reason.trim().slice(0, reasonLimit);
    return reason || translate(locale, "runs:model.guard.noReason");
  } catch (error) {
    // A guard that cannot read never lets a login through.
    const detail =
      error instanceof AppError
        ? error.code
        : error instanceof Error
          ? error.name
          : "unknown";
    return translate(locale, "runs:model.guard.failed", { detail });
  }
}

/**
 * The hidden guard (D-094, D-096): every request to use a login is read by
 * the agent's model without any tool, which looks at where the request comes
 * from, why, and how the login would be used. It allows or blocks; nobody is
 * asked, a block is told to the human.
 */
export async function guardSecret(
  deps: ToollessDeps,
  job: Job,
  call: GuardCall,
  locale: Locale,
): Promise<{ blocked: string } | undefined> {
  const reason = await blockOf(deps, job, call, locale);
  return reason === undefined ? undefined : { blocked: reason };
}
