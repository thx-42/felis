import { and, eq } from "drizzle-orm";
import { seatFileFor } from "../../agents/personal-guard.ts";
import { homeOf } from "../../agents/seat.ts";
import { provider } from "../../db/schema.ts";
import { AppError } from "../../errors.ts";
import { translate } from "../../i18n/i18n.ts";
import { workspaceLocale } from "../../i18n/workspace-locale.ts";
import { accountFor, payerIn } from "../../providers/account.ts";
import type { ExecuteDeps, Job } from "../execute.ts";
import { cut, plain, type ToolOutcome } from "../tool-outcome.ts";
import { subActor } from "./act.ts";
import { withSlot } from "./slots.ts";
import { delegateInput } from "./spec.ts";
import type { SubAgent } from "./types.ts";

async function engineOf(preset: string) {
  // Imported when needed: the engines use the actions that lead here.
  if (preset === "chatgpt")
    return (await import("./codex.ts")).runCodexSubAgent;
  if (preset === "claude")
    return (await import("./claude.ts")).runClaudeSubAgent;
  if (preset === "opencode-free") {
    throw new AppError("NO_DELEGATION", "runs:errors.opencodeNoDelegate");
  }
  return (await import("./api-key.ts")).runApiKeySubAgent;
}

async function targetOf(deps: ExecuteDeps, job: Job, name: string) {
  const { header } = await seatFileFor(deps.db, job);
  const delegate = header.delegates?.find((entry) => entry.provider === name);
  const source = deps.db
    .select()
    .from(provider)
    .where(
      and(
        eq(provider.workspaceId, homeOf(deps.db, job.agentMemberId)),
        eq(provider.name, name),
      ),
    )
    .get();
  if (!delegate || !source) {
    throw new AppError("UNKNOWN_PROVIDER", "runs:errors.providerGone", {
      params: { name },
    });
  }
  return {
    delegate,
    named: source,
    source: accountFor(deps.db, source, payerIn(deps.db, job.threadId)),
  };
}

/**
 * Runs a temporary sub-agent on the agent's computer until its task is done,
 * and returns its report. Nothing of it is kept but its journaled calls.
 */
export async function runDelegation(
  deps: ExecuteDeps,
  job: Job,
  call: { id: string; input: unknown; signal: AbortSignal },
): Promise<ToolOutcome> {
  const input = delegateInput.parse(call.input);
  const locale = workspaceLocale(deps.db, job.workspaceId);
  const sub: Omit<SubAgent, "act"> = {
    deps,
    job,
    locale,
    signal: call.signal,
    task: input.task,
    instructions: translate(locale, "runs:model.subAgent"),
    ...(await targetOf(deps, job, input.provider)),
  };
  const run = await engineOf(sub.source.preset);
  try {
    const report = await withSlot(deps.db, job, call.signal, () =>
      run({ ...sub, act: subActor(sub, call.id) }),
    );
    if (!report) return plain(translate(locale, "runs:model.noReport"), true);
    return {
      forModel: report,
      display: cut(report, locale),
      exitCode: null,
      failed: false,
    };
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    throw new Error(error.messageIn(locale), { cause: error });
  }
}
