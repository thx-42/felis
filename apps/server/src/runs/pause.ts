import { type Card, type RunUsage, runUsageSchema } from "@felis/shared";
import type { ModelMessage } from "ai";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { postMessage } from "../chat/post-message.ts";
import type { Database } from "../db/database.ts";
import { run } from "../db/schema.ts";
import type { ExecuteDeps, Job, Step } from "./execute.ts";
import { postedChars } from "./finish.ts";
import { handoverAsk, handoverToolName } from "./handover.ts";
import { hasSteers } from "./held.ts";
import { appendEvent, runText } from "./journal.ts";
import { callsByModelId } from "./tool-calls.ts";
import { askUserInput } from "./tools.ts";

// The steps were written by the AI SDK; they are only read back for it.
const stepsSchema = z.array(z.custom<ModelMessage>((value) => value !== null));

export function loadSteps(db: Database, runId: string): ModelMessage[] {
  const row = db
    .select({ steps: run.stepsJson })
    .from(run)
    .where(eq(run.id, runId))
    .get();
  return stepsSchema.parse(row?.steps ?? []);
}

export function loadUsage(db: Database, runId: string): RunUsage | undefined {
  const row = db
    .select({ usage: run.usageJson })
    .from(run)
    .where(eq(run.id, runId))
    .get();
  if (!row?.usage) return undefined;
  const parsed = runUsageSchema.safeParse(row.usage);
  return parsed.success ? parsed.data : undefined;
}

export function saveSteps(
  db: Database,
  runId: string,
  steps: ModelMessage[],
): void {
  db.update(run).set({ stepsJson: steps }).where(eq(run.id, runId)).run();
}

/**
 * What the agent wrote before acting becomes a message, so its actions show
 * after the words that announce them.
 */
export function postText(db: Database, job: Job): void {
  const whole = runText(db, job.runId);
  const text = whole.slice(postedChars(db, job.runId)).trim();
  db.transaction(() => {
    if (text) {
      postMessage(db, {
        threadId: job.threadId,
        authorMemberId: job.agentMemberId,
        bodyMd: text,
        runId: job.runId,
      });
    }
    db.update(run)
      .set({ postedChars: whole.length })
      .where(eq(run.id, job.runId))
      .run();
  });
}

/**
 * Pauses a run until a human decides or answers: what the agent wrote so far
 * becomes a message, with the question if it asked one.
 */
export function pauseRun(
  db: Database,
  job: Job,
  ask?: { card?: Card | undefined; question?: string | undefined },
  usage?: RunUsage | undefined,
): void {
  const { runId, threadId, workspaceId } = job;
  const whole = runText(db, runId);
  const text = whole.slice(postedChars(db, runId)).trim();
  const body = [text, ask?.question].filter(Boolean).join("\n\n");
  db.transaction(() => {
    if (body || ask?.card) {
      postMessage(db, {
        threadId,
        authorMemberId: job.agentMemberId,
        bodyMd: body,
        runId,
        ...(ask?.card && { card: ask.card }),
      });
    }
    db.update(run)
      .set({
        status: "waiting",
        postedChars: whole.length,
        ...(usage && { usageJson: usage }),
      })
      .where(eq(run.id, runId))
      .run();
    appendEvent(db, workspaceId, "run.waiting", { runId, threadId });
  });
}

export function resumeRun(db: Database, runId: string): void {
  db.update(run).set({ status: "running" }).where(eq(run.id, runId)).run();
}

const silentFinishTools = new Set([
  "remember",
  "update_memory",
  "forget_memory",
]);

/** A valid card paired only with silent memory writes needs no extra model step. */
export function canFinishWithCard(
  deps: ExecuteDeps,
  job: Job,
  step: Step,
): boolean {
  if (step.card === undefined || step.calls.length === 0) return false;
  if (!step.calls.every((call) => silentFinishTools.has(call.toolName))) {
    return false;
  }
  if (hasSteers(deps.db, job.runId)) return false;
  const rows = callsByModelId(
    deps.db,
    job.runId,
    step.calls.map((call) => call.toolCallId),
  );
  return (
    rows.length === step.calls.length &&
    rows.every((row) => row.status === "done")
  );
}

/** Pauses on the first question asked, or on a call that needs a decision. */
export function pauseOnStep(
  deps: ExecuteDeps,
  job: Job,
  step: Step,
  usage: RunUsage | undefined,
): void {
  const handover = step.calls.find(
    (call) => call.toolName === handoverToolName,
  );
  const handed = handover && handoverAsk(job.agentMemberId, handover.input);
  if (handed) {
    pauseRun(deps.db, job, handed, usage);
    return;
  }
  const asked = step.calls.find((call) => call.toolName === "ask_user");
  const question = askUserInput.safeParse(asked?.input);
  if (!question.success) {
    pauseRun(deps.db, job, undefined, usage);
    return;
  }
  const { options = [], details, multiple = false } = question.data;
  pauseRun(
    deps.db,
    job,
    {
      question: question.data.question,
      card: {
        kind: "choices",
        question: question.data.question,
        options,
        ...(details === undefined ? {} : { details }),
        multiple,
      },
    },
    usage,
  );
}
