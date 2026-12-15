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
import { speakerIn } from "../providers/account.ts";
import type { SecretRegistry } from "../secret-registry.ts";
import { agentsNamedBy } from "./agent-mentions.ts";
import { runAgent } from "./engines.ts";
import type { ExecuteDeps, Job } from "./execute.ts";
import { finishRun, type Outcome } from "./finish.ts";
import { releaseHeld } from "./held.ts";
import { createHeldAnswers } from "./held-answers.ts";
import { createJob, jobOf, type RunServiceDeps } from "./job.ts";
import { resumeRun } from "./pause.ts";

/** « kept »: those waiting behind a stopped run answer all the same. */
export type Line = "kept";

type Active = { job: Job; controller: AbortController; done: Promise<void> };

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
      outcome = { status: "cancelled" };
    } else {
      deps.logger?.warn({ err: error, runId: job.runId }, "Response failed");
      outcome = {
        status: "error",
        error: failure(
          deps.registry,
          error,
          workspaceLocale(deps.db, job.workspaceId),
        ),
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
function answering(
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
function joined(queued: string[], agents: string[]): string[] {
  return [...queued, ...agents.filter((agent) => !queued.includes(agent))];
}

async function stop(current: Active | undefined): Promise<void> {
  current?.controller.abort();
  await current?.done;
}

/** Resolves once nothing is running. */
async function allStopped(active: Map<string, Active>): Promise<void> {
  while (active.size > 0) {
    await Promise.all([...active.values()].map((entry) => entry.done));
  }
}

/** The run, driven to its end: the agents its message names, if any. */
function runToEnd(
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
function ended(deps: RunServiceDeps, job: Job): void {
  deps.naming?.after(job.threadId);
  deps.onRunEnded?.(job.agentMemberId);
  deps.onJobEnded?.(job);
}

/**
 * Takes the agent next in line in the thread, in order (D-048), past those
 * deleted while they waited (D-240).
 */
function takeFirst(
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
function newJob(
  db: RunServiceDeps["db"],
  queues: Map<string, string[]>,
  [threadId, agent, requester]: [string, string, string | null | undefined],
): Job {
  const rest = (queues.get(threadId) ?? []).filter((one) => one !== agent);
  if (rest.length > 0) queues.set(threadId, rest);
  else queues.delete(threadId);
  return createJob(db, threadId, agent, requester);
}

/** One run at a time per thread; messages sent meanwhile get the next one. */
export function createRunQueue(deps: RunServiceDeps, execution: ExecuteDeps) {
  const active = new Map<string, Active>();
  const followUps = new Map<string, string[]>();
  const held = createHeldAnswers();

  const start = (thread: string, agent: string, requester?: string | null) =>
    launch(newJob(deps.db, followUps, [thread, agent, requester]), undefined);

  /** Starts the next agent in line, unless a goal's turn took the thread. */
  function next(threadId: string): void {
    if (active.has(threadId) || held.release(threadId, resume)) return;
    const agent = takeFirst(deps.db, followUps, threadId);
    if (agent !== undefined) start(threadId, agent);
  }

  function launch(job: Job, answer: string | undefined): string {
    const { threadId } = job;
    const controller = new AbortController();
    const done = runToEnd(deps, execution, job, controller.signal, answer)
      .then((named) => enqueue(threadId, named, false))
      .finally(() => {
        active.delete(threadId);
        ended(deps, job);
        next(threadId);
      });
    active.set(threadId, { job, controller, done });
    return job.runId;
  }

  /** Continues a waiting run (with its answer); true if it now holds the thread. */
  function resume(runId: string, answer?: string): boolean {
    const job = jobOf(deps.db, runId);
    if (job.status !== "waiting") return false;
    // An open CLI turn waits on this run: it goes on where it stopped.
    const cli = execution.wakeups.has(runId);
    if (!cli && active.has(job.threadId)) {
      held.hold(job.threadId, runId, answer);
      return false;
    }
    resumeRun(deps.db, runId);
    if (cli) execution.wakeups.wake(runId, answer);
    else launch(job, answer);
    return !cli;
  }

  function enqueue(threadId: string, named: string[], byDefault = true) {
    const agents = answering(deps.db, threadId, named, byDefault);
    followUps.set(threadId, joined(followUps.get(threadId) ?? [], agents));
  }

  /** The named agents answer one after the other, else the principal (D-048). */
  function respond(threadId: string, named: string[] = []): void {
    enqueue(threadId, named);
    next(threadId);
  }

  return {
    start,
    respond,
    resume,
    runningIn: (threadId: string) => active.get(threadId)?.job.runId,
    /** Resolves once the thread's current run stopped. */
    stopped: async (threadId: string) => active.get(threadId)?.done,
    async cancel(threadId: string, runId: string, line?: Line): Promise<void> {
      if (active.get(threadId)?.job.runId !== runId) return;
      if (line !== "kept") followUps.delete(threadId);
      await stop(active.get(threadId));
    },
    idle: () => allStopped(active),
  };
}
