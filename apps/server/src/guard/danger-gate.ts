import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import type { Verdict } from "../permissions/authorize.ts";
import type { ExecuteDeps, Job } from "../runs/execute.ts";
import { type DangerCall, opinionOn } from "./danger.ts";
import { enteredRun } from "./entered.ts";

export type Gated = {
  verdict: Verdict;
  refusal?: string | undefined;
  guard?: string | undefined;
};

/**
 * A dangerous action the rules allow (a command, a write, a server's tool
 * that changes things, a delegation, the Mac's screen) is shown to the hidden
 * guard once outside text has reached the run, or when no human started it
 * (D-227). The guard gives an outside opinion: it sees the request and the
 * action, never the texts, and says whether the action is valid.
 *
 * Its "no" is told to the agent, who may do otherwise; it is not asked of a
 * human. Only a guard that cannot answer hands the choice to the human, when
 * there is one.
 */
export async function gateDanger(
  deps: ExecuteDeps,
  job: Job,
  call: DangerCall & { verdict: Verdict; risky: boolean },
): Promise<Gated> {
  if (!call.risky || call.verdict !== "allow") return { verdict: call.verdict };
  const entered = enteredRun(deps.db, job);
  if (
    entered.outside.length === 0 &&
    !entered.noHuman &&
    entered.provenanceKnown
  ) {
    return { verdict: call.verdict };
  }
  const locale = workspaceLocale(deps.db, job.workspaceId);
  const opinion = await opinionOn(deps, job, entered, call, locale);
  if (opinion.kind === "allow") return { verdict: call.verdict };
  if (opinion.kind === "unreadable" && !entered.noHuman) {
    return { verdict: "ask", guard: opinion.reason };
  }
  deps.notices?.guardBlocked(job, opinion.reason);
  return {
    verdict: "deny",
    guard: opinion.reason,
    refusal: translate(locale, "runs:model.guard.danger.refused", {
      reason: opinion.reason,
    }),
  };
}
