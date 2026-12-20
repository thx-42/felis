import {
  type Card,
  type HandoverOutcome,
  isMcpToolName,
  type ToolDecision,
} from "@felis/shared";
import { and, desc, eq } from "drizzle-orm";
import { readAgentFile, writeAgentFile } from "../agents/agent-store.ts";
import { maySteer } from "../agents/personal-guard.ts";
import { seatOf } from "../agents/seat.ts";
import { answerForRole } from "../approvals/role-vote.ts";
import { askerOf, type Counted, mayDecideForRole } from "../approvals/votes.ts";
import { readCard } from "../chat/card.ts";
import { threadWriter } from "../chat/threads.ts";
import type { Database } from "../db/database.ts";
import { message, run } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { confirmationAnswer } from "../mcp/confirmation.ts";
import { forRequester } from "../permissions/requester.ts";
import { requesterOf } from "../roles/requester-of.ts";
import { assertMayChangeAgent, assertUnlocked } from "../roles/role-guard.ts";
import { execute } from "./actions.ts";
import type { ExecuteDeps } from "./execute.ts";
import { jobOf } from "./job.ts";
import { resolveMcpCall } from "./mcp-catalog.ts";
import { threadContext } from "./prompt.ts";
import { agentFileOf } from "./responder.ts";
import { callOf, confirmationOf, decideCall, runCalls } from "./tool-calls.ts";
import { toolTouched } from "./touched.ts";

type Resume = (runId: string, answer?: string) => void;

const handoverAnswers = {
  done: "runs:model.handoverDone",
  failed: "runs:model.handoverFailed",
} as const;

export function waitingRun(db: Database, threadId: string) {
  return db
    .select({ id: run.id })
    .from(run)
    .where(and(eq(run.threadId, threadId), eq(run.status, "waiting")))
    .orderBy(desc(run.id))
    .get();
}

const pendingOf = (db: Database, runId: string) =>
  runCalls(db, runId).filter((row) => row.status === "pending");

/**
 * Calls still to decide, or approved by a human and still working: the run
 * resumes after them all. A call running on its own (a delegation waiting on
 * its sub-agent) does not hold it.
 */
export const unfinishedOf = (db: Database, runId: string) =>
  runCalls(db, runId).filter(
    (row) =>
      row.status === "pending" ||
      (row.status === "running" && row.decidedBy !== null),
  );

/**
 * A human wrote in a thread where a run waits: the message answers its
 * question, or explains why its pending calls are refused. Returns false when
 * no run waits there for this human.
 */
export function answerWaiting(
  db: Database,
  input: {
    threadId: string;
    messageId: string;
    bodyMd: string;
    userId: string;
  },
  resume: Resume,
): boolean {
  const waiting = waitingRun(db, input.threadId);
  if (!waiting || !maySteer(db, waiting.id, input.userId)) return false;
  // The run already sees this message as its answer, not as history.
  db.update(message)
    .set({ runId: waiting.id })
    .where(eq(message.id, input.messageId))
    .run();
  const all = pendingOf(db, waiting.id);
  // A role's ask waits for those who decide it: the asker's words never
  // refuse it (D-298); theirs refuse it, as a "no" would.
  const { workspaceId } = jobOf(db, waiting.id);
  const decides = (id: string) =>
    mayDecideForRole(db, workspaceId, input.userId, askerOf(db, id));
  const pending = all.filter(
    (row) => row.askFrom !== "role" || decides(row.id),
  );
  for (const row of pending) {
    decideCall(db, {
      id: row.id,
      allow: false,
      userId: input.userId,
      reason: input.bodyMd,
    });
  }
  if (pending.length < all.length) return true;
  resume(waiting.id, pending.length > 0 ? undefined : input.bodyMd);
  return true;
}

/** Gives the agent full access: a human click on its power zone. */
async function grantFullAccess(db: Database, agentMemberId: string) {
  if (seatOf(db, agentMemberId)?.works === false) return;
  const path = agentFileOf(db, agentMemberId);
  const file = await readAgentFile(path);
  const { access: _dropped, ...header } = file.header;
  await writeAgentFile(path, { ...file, header });
}

/** "Always" on a server's tool: that tool no longer asks. */
async function grantTool(
  db: Database,
  job: { agentMemberId: string; workspaceId: string },
  row: { toolName: string; inputJson: unknown },
) {
  if (seatOf(db, job.agentMemberId)?.works === false) return;
  const path = agentFileOf(db, job.agentMemberId);
  const file = await readAgentFile(path);
  const resolved = resolveMcpCall(
    db,
    { ...job, header: file.header },
    { toolName: row.toolName, input: row.inputJson },
  );
  if (!resolved) return;
  const { server, tool } = resolved.found;
  const mcp = file.header.mcp?.map((grant) =>
    grant.server === server.name
      ? { ...grant, tools: { ...grant.tools, [tool.name]: "allow" as const } }
      : grant,
  );
  await writeAgentFile(path, {
    ...file,
    header: { ...file.header, ...(mcp && { mcp }) },
  });
}

/** Records "always" and returns the waiting calls it answers. */
async function grantAlways(
  db: Database,
  input: {
    userId: string;
    job: { runId: string; agentMemberId: string; workspaceId: string };
    row: { toolName: string; inputJson: unknown };
  },
) {
  const { userId, job, row } = input;
  // "Always" changes the agent: a locked team takes one yes at a time.
  assertUnlocked(db, job.workspaceId, job.agentMemberId);
  const seat = seatOf(db, job.agentMemberId);
  if (!seat) throw new AppError("NOT_FOUND", "runs:errors.agentNotFound");
  assertMayChangeAgent(db, userId, seat.agentId);
  // A role's ask is the owner's, one at a time: "always" never answers it.
  const pending = pendingOf(db, job.runId).filter(
    (other) => other.askFrom !== "role",
  );
  if (isMcpToolName(row.toolName)) {
    await grantTool(db, job, row);
    return pending.filter((other) => other.toolName === row.toolName);
  }
  // Full access answers the other calls that wait too.
  await grantFullAccess(db, job.agentMemberId);
  return pending;
}

/** Throws unless this human may direct the run (D-229). */
function assertMaySteer(db: Database, runId: string, userId: string): void {
  if (!maySteer(db, runId, userId)) {
    throw new AppError("AGENT_OWNER_ONLY", "runs:errors.ownerDecides");
  }
}

/** A human allows or denies a pending call; the run resumes once none waits. */
export async function decide(
  deps: ExecuteDeps,
  input: { userId: string; toolCallId: string; decision: ToolDecision },
  resume: Resume,
): Promise<Counted | undefined> {
  const { db } = deps;
  const row = callOf(db, input.toolCallId);
  if (!row) throw new AppError("NOT_FOUND", "runs:errors.actionNotFound");
  const job = jobOf(db, row.runId);
  if (row.status !== "pending") {
    throw new AppError("ALREADY_DECIDED", "runs:errors.alreadyDecided");
  }
  const { reason } = input.decision;
  const asked = input.decision.decision;
  // A role's ask: those who may decide vote, wherever the thread is (D-298).
  const forRole = row.askFrom === "role";
  const roleSaid = forRole && answerForRole(deps, { ...input, row, job });
  if (typeof roleSaid === "object") return roleSaid;
  if (!forRole) {
    threadWriter(db, input.userId, job.threadId);
    assertMaySteer(db, row.runId, input.userId);
  }
  // "Always" never answers a role's ask: it would change the agent.
  const decision = roleSaid || asked;
  const allow = decision !== "deny";
  const requester = requesterOf(db, job);
  const targets =
    decision === "always"
      ? await grantAlways(db, { userId: input.userId, job, row })
      : [row];
  for (const target of targets) {
    const decided = decideCall(db, {
      id: target.id,
      allow,
      userId: input.userId,
      ...(reason !== undefined && { reason }),
    });
    if (!decided && target.id === row.id) {
      throw new AppError("ALREADY_DECIDED", "runs:errors.alreadyDecided");
    }
    if (decided && decision !== "deny") {
      const confirm = confirmationOf(target);
      // What it starts (a sub-agent's calls) still works for the requester.
      await forRequester(requester, () =>
        execute(deps, job, target.id, {
          toolName: target.toolName,
          input: target.inputJson,
          answer: confirm && confirmationAnswer(confirm, decision),
        }),
      );
    } else if (decided) {
      toolTouched(deps, job, target.id);
    }
  }
  // Another approval of this turn may still be running its tool: the last
  // one to end resumes the run, once.
  if (unfinishedOf(db, row.runId).length === 0) resume(row.runId);
  return undefined;
}

/** The question that ends a thread, and the run waiting on it, if any. */
function lastAsk(db: Database, threadId: string) {
  const last = db
    .select()
    .from(message)
    .where(eq(message.threadId, threadId))
    .orderBy(desc(message.id))
    .get();
  const card = last ? readCard(last.card) : null;
  return { last, card, waiting: waitingRun(db, threadId) };
}

function closeCard(db: Database, messageId: string, card: Card) {
  db.update(message)
    .set({ card: { ...card, dismissed: true } })
    .where(eq(message.id, messageId))
    .run();
}

/**
 * A human says how a hand-over went, with a button: the agent is told and
 * nothing is written in the thread in their name.
 */
export function answerHandover(
  db: Database,
  input: { threadId: string; userId: string; outcome: HandoverOutcome },
  resume: Resume,
): string {
  const context = threadContext(db, input.threadId);
  threadWriter(db, input.userId, input.threadId);
  const { last, card, waiting } = lastAsk(db, input.threadId);
  if (!last || card?.kind !== "handover" || card.dismissed || !waiting) {
    throw new AppError("NO_QUESTION", "runs:errors.noQuestion");
  }
  assertMaySteer(db, waiting.id, input.userId);
  closeCard(db, last.id, card);
  const locale = workspaceLocale(db, context.workspace.id);
  resume(waiting.id, translate(locale, handoverAnswers[input.outcome]));
  return context.workspace.id;
}

/**
 * A human passes the question that ends the thread: the card says so, and a
 * run waiting on it goes on with that news. Every question can be passed,
 * those of an agent's birth included.
 */
export async function skipQuestion(
  db: Database,
  input: { threadId: string; userId: string },
  resume: Resume,
): Promise<string> {
  const context = threadContext(db, input.threadId);
  threadWriter(db, input.userId, input.threadId);
  const { last, card, waiting } = lastAsk(db, input.threadId);
  // A question waits either on a card to tick, or on a run that asked.
  const asking =
    waiting !== undefined && pendingOf(db, waiting.id).length === 0;
  const open =
    (card?.kind === "choices" || card?.kind === "handover") && !card.dismissed;
  if (!last || (!open && !asking)) {
    throw new AppError("NO_QUESTION", "runs:errors.noQuestion");
  }
  if (asking) assertMaySteer(db, waiting.id, input.userId);
  if (open) closeCard(db, last.id, card);
  if (asking) {
    const locale = workspaceLocale(db, context.workspace.id);
    resume(waiting.id, translate(locale, "runs:model.skippedAnswer"));
  }
  return context.workspace.id;
}
