import { delegateToolName, subscriptionPresetSchema } from "@felis/shared";
import { and, eq, inArray } from "drizzle-orm";
import { retired } from "../agents/retired.ts";
import { expireRoleAsks } from "../approvals/expiry.ts";
import { writersIn } from "../chat/access.ts";
import { provider, run } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { createGoalEngine } from "../goals/goal-engine.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import {
  answerHandover,
  answerWaiting,
  decide,
  skipQuestion,
} from "./decisions.ts";
import type { ExecuteDeps } from "./execute.ts";
import { finishRun } from "./finish.ts";
import { asksHuman } from "./handover.ts";
import { releaseHeld } from "./held.ts";
import { jobOf, type RunServiceDeps } from "./job.ts";
import { createNaming } from "./naming.ts";
import { loadSteps } from "./pause.ts";
import type { Peers } from "./peers.ts";
import { createRunQueue, type Line } from "./queue.ts";
import { createSignals } from "./signals.ts";
import { openCalls } from "./step-results.ts";
import {
  decideCall,
  dropDelegatedCalls,
  interruptCalls,
  runCalls,
} from "./tool-calls.ts";
import { createWakeups } from "./wakeups.ts";

type Queue = ReturnType<typeof createRunQueue>;

/** Stops a run; a waiting one closes the questions and requests it left. */
async function cancelRun(
  deps: RunServiceDeps,
  queue: Queue,
  signals: ReturnType<typeof createSignals>,
  runId: string,
  line?: Line,
): Promise<void> {
  const job = jobOf(deps.db, runId);
  if (job.status !== "waiting") {
    await queue.cancel(job.threadId, runId, line);
    return;
  }
  for (const row of runCalls(deps.db, runId)) {
    if (row.status === "pending") {
      decideCall(deps.db, { id: row.id, allow: false, userId: "" });
    }
  }
  // An open CLI turn still holds the run: stopping it finishes it.
  if (queue.runningIn(job.threadId) === runId) {
    await queue.cancel(job.threadId, runId, line);
    return;
  }
  finishRun(deps.db, job, { status: "cancelled" });
  signals.notify(job.workspaceId);
  // No turn of the queue ends here: the goal it was for is told (D-232).
  deps.onJobEnded?.(job);
}

/** Stops whatever replies a thread still has open. */
async function stopThread(
  deps: RunServiceDeps,
  queue: Queue,
  signals: ReturnType<typeof createSignals>,
  threadId: string,
): Promise<void> {
  const open = deps.db
    .select({ id: run.id })
    .from(run)
    .where(
      and(
        eq(run.threadId, threadId),
        inArray(run.status, ["running", "waiting"]),
      ),
    )
    .all();
  for (const { id } of open) await cancelRun(deps, queue, signals, id);
}

/** An agent removed from a room cannot be made to answer there again. */
function assertStillThere(
  db: RunServiceDeps["db"],
  { threadId, agentMemberId }: { threadId: string; agentMemberId: string },
): void {
  const gone = writersIn(db, threadId, [agentMemberId]).length === 0;
  if (gone || retired(db, agentMemberId)) {
    throw new AppError("RUN_NOT_RETRYABLE", "runs:errors.agentNoAccess");
  }
}

/** A run waiting on a human's approval, question or handover must not resume by itself. */
function waitingOnHuman(db: RunServiceDeps["db"], runId: string): boolean {
  if (runCalls(db, runId).some((call) => call.status === "pending")) {
    return true;
  }
  return openCalls(loadSteps(db, runId)).some((call) =>
    asksHuman(call.toolName),
  );
}

/**
 * At startup: runs left running by a stopped server are interrupted, and so
 * are the calls they were running. Waiting runs keep waiting unless a call
 * they were running was cut. A run cut while it delegated goes on: the
 * delegation reads as cut (tranche 8).
 */
function recover(deps: RunServiceDeps, queue: Queue): void {
  const orphans = deps.db
    .select({ id: run.id, status: run.status, preset: provider.preset })
    .from(run)
    .leftJoin(provider, eq(provider.id, run.providerId))
    .where(inArray(run.status, ["running", "waiting"]))
    .all();
  for (const { id, status, preset } of orphans) {
    const job = jobOf(deps.db, id);
    if (queue.runningIn(job.threadId) === id) continue;
    const calls = runCalls(deps.db, id);
    // A delegation cut by the restart: the agent goes on and may hand it again.
    const delegating = calls.some(
      (call) => call.toolName === delegateToolName && call.status === "running",
    );
    const interrupted = calls.some((call) => call.status === "running");
    interruptCalls(deps.db, id);
    const dropped = dropDelegatedCalls(deps.db, id);
    // A CLI turn died with the server: the human's answer opens a new one.
    if (
      status === "waiting" &&
      !dropped &&
      subscriptionPresetSchema.safeParse(preset).success
    ) {
      continue;
    }
    if (status === "running" && delegating) {
      // Goes on from its saved steps, through the path of a waiting run.
      deps.db
        .update(run)
        .set({ status: "waiting" })
        .where(eq(run.id, id))
        .run();
      queue.resume(id);
      continue;
    }
    if (status === "waiting") {
      // A call allowed just before the restart ended in error: go on. A
      // question or an approval still waits for its human.
      if (interrupted || !waitingOnHuman(deps.db, id)) queue.resume(id);
      continue;
    }
    finishRun(deps.db, job, {
      status: "interrupted",
      error: translate(
        workspaceLocale(deps.db, job.workspaceId),
        "runs:errors.interruptedRestart",
      ),
    });
    // The queue lived in memory: what waited for this turn is answered now.
    if (releaseHeld(deps.db, id)) {
      queue.respond(job.threadId, [job.agentMemberId]);
    }
  }
}

/** A turn that ends also ends its agent's screen session (D-198). */
function endingScreen(deps: RunServiceDeps): RunServiceDeps {
  return {
    ...deps,
    onRunEnded: (agentMemberId) => {
      deps.onRunEnded?.(agentMemberId);
      deps.mac?.turnEnded(agentMemberId);
    },
  };
}

/** What a human says to the agents, by a message or a button. */
function humanAnswers(execution: ExecuteDeps, queue: Queue) {
  const { db, notify } = execution;
  return {
    /** A human message in a thread: answers a waiting run, or starts one. */
    respond(
      threadId: string,
      posted?: { messageId: string; bodyMd: string; userId: string },
      /** Agents the message names: they answer instead (D-048). */
      agents: string[] = [],
    ): void {
      const answered =
        posted !== undefined &&
        answerWaiting(db, { threadId, ...posted }, queue.resume);
      if (!answered) queue.respond(threadId, agents, posted);
    },
    /** A message the working agent reads now: only the others it names wait. */
    steer(threadId: string, agents: string[]): void {
      if (agents.length > 0) queue.respond(threadId, agents);
    },
    decide: (input: Parameters<typeof decide>[1]) =>
      decide(execution, input, queue.resume),
    /** Refuses the role asks left unanswered too long (D-298). */
    expireAsks: (now?: number) => expireRoleAsks(execution, queue.resume, now),
    async skip(input: { threadId: string; userId: string }): Promise<void> {
      notify(await skipQuestion(db, input, queue.resume));
    },
    handover(input: Parameters<typeof answerHandover>[1]): void {
      notify(answerHandover(db, input, queue.resume));
    },
  };
}

export function createRunService(given: RunServiceDeps) {
  const deps: RunServiceDeps = {
    ...endingScreen(given),
    onJobEnded: (job) => execution.goals?.ended(job),
  };
  const signals = createSignals();
  const execution: ExecuteDeps = {
    ...deps,
    wakeups: createWakeups(),
    notify: signals.notify,
  };
  const naming = deps.namesSessions
    ? createNaming(deps, signals.notify)
    : undefined;
  const queue = createRunQueue({ ...deps, naming }, execution);
  const engine = createGoalEngine({
    ...deps,
    notify: signals.notify,
    start: queue.start,
    cancel: (runId) => cancelRun(deps, queue, signals, runId),
    busy: (threadId) => queue.runningIn(threadId) !== undefined,
  });
  execution.goals = engine;
  const peers: Peers = {
    async work(threadId, agentMemberId, requester) {
      const runId = queue.start(threadId, agentMemberId, requester);
      await queue.finished(runId);
      return runId;
    },
    busy: (threadId) => queue.runningIn(threadId) !== undefined,
  };
  execution.peers = peers;

  return {
    signals,
    dataDir: deps.dataDir,
    ...humanAnswers(execution, queue),
    /** The run at work in the thread, if any. */
    runningIn: queue.runningIn,
    async idle(): Promise<void> {
      // A goal checked may start new turns (D-232).
      do await queue.idle();
      while (await engine.idle());
      await naming?.idle();
    },
    /** Goals: what makes them go on, pause and stop (D-232). */
    goals: engine,
    /** A workflow's agent node: the run, once it stopped (D-081). */
    work: peers.work,
    stopThread: (threadId: string) =>
      stopThread(deps, queue, signals, threadId),
    cancel: (runId: string) => cancelRun(deps, queue, signals, runId),
    /** Its agent is gone: those waiting behind it answer all the same. */
    dismiss: (runId: string) => cancelRun(deps, queue, signals, runId, "kept"),
    retry(runId: string): string {
      const previous = jobOf(deps.db, runId);
      assertStillThere(deps.db, previous);
      if (queue.runningIn(previous.threadId) || previous.status === "done") {
        throw new AppError("RUN_NOT_RETRYABLE", "runs:errors.runNotRetryable");
      }
      return queue.start(
        previous.threadId,
        previous.agentMemberId,
        previous.requester,
      );
    },
    recover(): void {
      recover(deps, queue);
      engine.recover();
    },
  };
}

export type RunService = ReturnType<typeof createRunService>;
