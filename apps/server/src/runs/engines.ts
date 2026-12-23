import { and, eq } from "drizzle-orm";
import { homeOf } from "../agents/seat.ts";
import { provider, run } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { forRequester, mayTalk } from "../permissions/requester.ts";
import { aiSettingsOf } from "../providers/ai-settings.ts";
import { requesterOf } from "../roles/requester-of.ts";
import { runClaude } from "./claude-run.ts";
import { runCodex } from "./codex-run.ts";
import type { ExecuteDeps, Job } from "./execute.ts";
import { type LoopEnd, runLoop } from "./loop.ts";
import { runOpencode } from "./opencode-run.ts";
import { markFull, saysFull, untouched } from "./relay.ts";
import { runFileOf } from "./responder.ts";

/** The provider preset the agent answers with, if its provider still exists. */
async function presetOf(
  deps: ExecuteDeps,
  job: Job,
): Promise<string | undefined> {
  const file = await runFileOf(deps.db, job);
  return deps.db
    .select({ preset: provider.preset })
    .from(provider)
    .where(
      and(
        eq(provider.workspaceId, homeOf(deps.db, job.agentMemberId)),
        eq(provider.name, file.header.provider),
      ),
    )
    .get()?.preset;
}

/**
 * Runs a turn with the loop of the agent's provider: ours, or its CLI's. Every
 * action in it is weighed against what the requester's roles allow (D-297).
 */
export async function runAgent(
  deps: ExecuteDeps,
  job: Job,
  signal: AbortSignal,
  answer: string | undefined,
): Promise<LoopEnd> {
  const requester = requesterOf(deps.db, job);
  if (!mayTalk(requester)) {
    throw new AppError("TALK_REFUSED", "runs:errors.talkRefused");
  }
  return forRequester(requester, () => runWith(deps, job, signal, answer));
}

async function answerWith(
  deps: ExecuteDeps,
  job: Job,
  signal: AbortSignal,
  answer: string | undefined,
): Promise<LoopEnd> {
  const preset = await presetOf(deps, job);
  if (preset === "chatgpt") return runCodex(deps, job, signal, answer);
  if (preset === "claude") return runClaude(deps, job, signal, answer);
  if (preset === "opencode-free") return runOpencode(deps, job, signal, answer);
  return runLoop(deps, job, signal, answer);
}

/** The account that refused: the turn's own, or the one it could not start with. */
async function accountOf(deps: ExecuteDeps, job: Job) {
  const started = deps.db
    .select({ id: run.providerId })
    .from(run)
    .where(eq(run.id, job.runId))
    .get();
  const { header } = await runFileOf(deps.db, job);
  return deps.db
    .select({
      id: provider.id,
      name: provider.name,
      workspaceId: provider.workspaceId,
    })
    .from(provider)
    .where(
      started?.id
        ? eq(provider.id, started.id)
        : and(
            eq(provider.workspaceId, homeOf(deps.db, job.agentMemberId)),
            eq(provider.name, header.provider),
          ),
    )
    .get();
}

/** Answers, and starts over with the next account when one says it is full. */
async function runWith(
  deps: ExecuteDeps,
  job: Job,
  signal: AbortSignal,
  answer: string | undefined,
  tried: readonly string[] = [],
): Promise<LoopEnd> {
  try {
    return await answerWith(deps, job, signal, answer);
  } catch (error) {
    if (signal.aborted || !saysFull(error)) throw error;
    const full = await accountOf(deps, job);
    if (!full) throw error;
    markFull(full.id);
    if (!untouched(deps.db, job.runId)) throw error;
    const next = (await runFileOf(deps.db, job)).header.provider;
    const past = [...tried, full.name];
    if (past.includes(next)) throw error;
    deps.logger?.info(
      { runId: job.runId, from: full.name, to: next },
      "account full: another one answers",
    );
    if (aiSettingsOf(deps.db, full.workspaceId).warnSwitch) {
      deps.notices?.account?.(full.workspaceId, {
        kind: "switched",
        from: full.name,
        to: next,
      });
    }
    return runWith(deps, job, signal, answer, past);
  }
}
