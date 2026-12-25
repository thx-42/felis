import { eq } from "drizzle-orm";
import { mayAnswer } from "../agents/personal-guard.ts";
import { retired } from "../agents/retired.ts";
import { tryOn } from "../agents/try-on.ts";
import { artifactOfThread } from "../artifacts/chat-thread.ts";
import { writersIn } from "../chat/access.ts";
import { turnSignal } from "../computers/turn-signal.ts";
import { agentGroup, channel, thread } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { sessionOfThread } from "../projects/project-sessions.ts";
import { keepSessionTurn } from "../projects/session-checkpoint.ts";
import { type Speaker, speakerIn } from "../providers/account.ts";
import type { SecretRegistry } from "../secret-registry.ts";
import { agentsNamedBy } from "./agent-mentions.ts";
import { runAgent } from "./engines.ts";
import type { ExecuteDeps, Job } from "./execute.ts";
import { finishRun, type Outcome } from "./finish.ts";
import { releaseHeld } from "./held.ts";
import { createJob, type RunServiceDeps } from "./job.ts";

/** « kept »: those waiting behind a stopped run answer all the same. */
export type Line = "kept";

export type Active = {
  job: Job;
  controller: AbortController;
  done: Promise<void>;
};

export type Pending = {
  job: Job;
  answer: string | undefined;
  resolve: () => void;
};

function failure(
  registry: SecretRegistry,
  error: unknown,
  locale: ReturnType<typeof workspaceLocale>,
): string {
  if (error instanceof AppError) return error.messageIn(locale);
  // The SDK aborts a step whose provider went silent (modelTimeout).
  if (error instanceof DOMException && error.name === "TimeoutError") {
    return translate(locale, "runs:errors.modelSilent");
  }
  const detail = error instanceof Error ? error.message : String(error);
  return translate(locale, "runs:errors.modelFailed", {
    detail: registry.mask(detail.slice(0, 500)),
  });
}

async function drive(
  deps: RunServiceDeps,
  execution: ExecuteDeps,
  job: Job,
  signal: AbortSignal,
  answer: string | undefined,
): Promise<string[]> {
  let outcome: Outcome;
  try {
    const end = await runAgent(execution, job, signal, answer);
    if (end.status === "waiting") {
      // What waited for the run's end gets its own answer.
      const held = releaseHeld(deps.db, job.runId);
      execution.notify(job.workspaceId);
      deps.onTurn?.(job, "waiting");
      return held ? [job.agentMemberId] : [];
    }
    await tryOn(execution.db, job.agentMemberId, end.card);
    outcome = end;
  } catch (error) {
    if (signal.aborted) {
      outcome = { status: "cancelled", usage: job.usage };
    } else {
      deps.logger?.warn({ err: error, runId: job.runId }, "Response failed");
      outcome = {
        status: "error",
        error: failure(
          deps.registry,
          error,
          workspaceLocale(deps.db, job.workspaceId),
        ),
        usage: job.usage,
      };
    }
  }
  finishRun(deps.db, job, outcome);
  const missed = releaseHeld(deps.db, job.runId);
  execution.notify(job.workspaceId);
  // A message left unread is answered however the turn ended, stopped or failed.
  if (outcome.status !== "done") return missed ? [job.agentMemberId] : [];
  await keepTurn(deps, job);
  deps.onTurn?.(job, "done");
  // The agents its message names by @handle answer after it; a message sent
  // meanwhile and left unread gets its own answer.
  const named = agentsNamedBy(deps.db, job);
  return missed ? [job.agentMemberId, ...named] : named;
}

/** What a finished turn leaves to keep; a failure is logged, never the turn's. */
async function keepTurn(deps: RunServiceDeps, job: Job): Promise<void> {
  try {
    if (deps.projects) {
      await keepSessionTurn({ db: deps.db, linkOf: deps.projects.linkOf }, job);
    }
  } catch (error) {
    deps.logger?.warn({ err: error, runId: job.runId }, "Turn not kept");
  }
}

function principal(db: RunServiceDeps["db"], threadId: string): string[] {
  // A session of a project is its agent's to answer (D-172).
  const session = sessionOfThread(db, threadId);
  if (session?.state === "active") return [session.agentMemberId];
  // An artifact's conversation is answered by who made it, if it can (D-245).
  const author = artifactOfThread(db, threadId)?.authorMemberId;
  if (author && writersIn(db, threadId, [author]).length > 0) return [author];
  const row = db
    .select({
      agent: channel.principalAgentMemberId,
      chief: agentGroup.chiefMemberId,
      group: channel.principalGroupId,
    })
    .from(thread)
    .innerJoin(channel, eq(channel.id, thread.channelId))
    .leftJoin(agentGroup, eq(agentGroup.id, channel.principalGroupId))
    .where(eq(thread.id, threadId))
    .get();
  // A group is answered by its chief as of now (D-168).
  const lead = row?.group ? row.chief : row?.agent;
  return lead ? [lead] : [];
}

/** Those named, else the principal, among those in the channel. */
export function answering(
  db: RunServiceDeps["db"],
  threadId: string,
  named: string[],
  /** Without names, the channel's principal agent answers. */
  principalByDefault = true,
): string[] {
  const wanted =
    named.length > 0 || !principalByDefault ? named : principal(db, threadId);
  const speaker = speakerIn(db, threadId) ?? null;
  return writersIn(db, threadId, wanted).filter(
    (id) => !retired(db, id) && mayAnswer(db, id, speaker),
  );
}

/** Agents already waiting keep their place; others go after them. */
export function joined(queued: string[], agents: string[]): string[] {
  return [...queued, ...agents.filter((agent) => !queued.includes(agent))];
}

export async function stop(current: Active | undefined): Promise<void> {
  current?.controller.abort();
  await current?.done;
}

/** Resolves once nothing is running. */
export async function allStopped(active: Map<string, Active>): Promise<void> {
  while (active.size > 0) {
    await Promise.all([...active.values()].map((entry) => entry.done));
  }
}

/** The run, driven to its end: the agents its message names, if any. */
export function runToEnd(
  deps: RunServiceDeps,
  execution: ExecuteDeps,
  job: Job,
  signal: AbortSignal,
  answer: string | undefined,
): Promise<string[]> {
  const turn = () => drive(deps, execution, job, signal, answer);
  return turnSignal.run(signal, turn).catch((error: unknown) => {
    deps.logger?.error({ err: error, runId: job.runId }, "Run not closed");
    return [];
  });
}

/** What follows a run: its session is named, its computer may go. */
export function ended(deps: RunServiceDeps, job: Job): void {
  deps.naming?.after(job.threadId);
  deps.onRunEnded?.(job.agentMemberId);
  deps.onJobEnded?.(job);
}

/**
 * Takes the agent next in line in the thread, in order (D-048), past those
 * deleted while they waited (D-240).
 */
export function takeFirst(
  db: RunServiceDeps["db"],
  queues: Map<string, string[]>,
  threadId: string,
) {
  const line = queues.get(threadId) ?? [];
  const [agent, ...rest] = line.filter((one) => !retired(db, one));
  if (rest.length > 0) queues.set(threadId, rest);
  else queues.delete(threadId);
  return agent;
}

/** A new turn reads all that was written: its agent leaves the line. */
export function newJob(
  db: RunServiceDeps["db"],
  queues: Map<string, string[]>,
  [threadId, agent, requester]: [
    string,
    string,
    string | null | Speaker | undefined,
  ],
): Job {
  const rest = (queues.get(threadId) ?? []).filter((one) => one !== agent);
  if (rest.length > 0) queues.set(threadId, rest);
  else queues.delete(threadId);
  return createJob(db, threadId, agent, requester);
}
