import type { ToolCall } from "@felis/shared";
import { defaultLocale, delegateToolName } from "@felis/shared";
import { and, asc, eq, inArray } from "drizzle-orm";
import { roleStateOf } from "../approvals/role-state.ts";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { run, toolCall } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import {
  type McpConfirmation,
  mcpConfirmationSchema,
} from "../mcp/confirmation.ts";
import { serverTools } from "../mcp/store.ts";
import type { Verdict } from "../permissions/authorize.ts";
import {
  delegateSource,
  providerTargets,
  shownInput,
  sourceOf,
} from "./call-view.ts";
import type { ToolOutcome } from "./computer-tools.ts";
import { threadContext } from "./prompt.ts";

type Row = typeof toolCall.$inferSelect;

const statusOf = {
  allow: "running",
  ask: "pending",
  deny: "denied",
} as const satisfies Record<Verdict, Row["status"]>;

function localeOf(db: Database, threadId: string) {
  return workspaceLocale(db, threadContext(db, threadId).workspace.id);
}

/** Records a call with authorize()'s verdict: the decision journal. */
export function recordCall(
  db: Database,
  input: {
    runId: string;
    threadId: string;
    callId: string;
    toolName: string;
    input: unknown;
    summary: string;
    verdict: Verdict;
    parentId?: string | undefined;
    /** What a refusal tells the agent, when it is not the rule's own. */
    refusal?: string | undefined;
    /** Why the hidden guard blocked the call (D-096). */
    guard?: string | undefined;
    /** The asker's role wants a yes, and not the agent (D-297). */
    askFrom?: "role" | undefined;
  },
): Row {
  const denied = input.verdict === "deny";
  const refusal =
    input.refusal ??
    translate(localeOf(db, input.threadId), "runs:model.refusedByRule");
  const row = {
    id: newId(),
    runId: input.runId,
    threadId: input.threadId,
    callId: input.callId,
    parentId: input.parentId ?? null,
    toolName: input.toolName,
    inputJson: input.input,
    summary: input.summary,
    verdict: input.verdict,
    status: statusOf[input.verdict],
    decidedBy: null,
    resultText: denied ? refusal : null,
    displayText: denied && input.refusal !== undefined ? refusal : null,
    confirmation: null,
    guardReason: input.guard ?? null,
    askFrom: input.verdict === "ask" ? (input.askFrom ?? null) : null,
    exitCode: null,
    startedAt: new Date(),
    endedAt: denied ? new Date() : null,
  } satisfies Row;
  db.insert(toolCall).values(row).run();
  return row;
}

export function completeCall(
  db: Database,
  id: string,
  outcome: ToolOutcome,
): void {
  db.update(toolCall)
    .set({
      status: outcome.failed ? "error" : "done",
      resultText: outcome.forModel,
      displayText: outcome.display,
      exitCode: outcome.exitCode,
      confirmation: null,
      endedAt: new Date(),
    })
    .where(eq(toolCall.id, id))
    .run();
}

/** The server of an allowed call asks a human first: the call waits again. */
export function awaitConfirmation(
  db: Database,
  id: string,
  confirmation: McpConfirmation,
): void {
  db.update(toolCall)
    .set({ status: "pending", confirmation })
    .where(eq(toolCall.id, id))
    .run();
}

/** The server's question a pending call waits on, if that is why it waits. */
export function confirmationOf(row: Row): McpConfirmation | undefined {
  if (row.confirmation === null) return undefined;
  return mcpConfirmationSchema.parse(row.confirmation);
}

export function failCall(db: Database, id: string, reason: string): void {
  db.update(toolCall)
    .set({
      status: "error",
      resultText: reason,
      displayText: reason,
      confirmation: null,
      endedAt: new Date(),
    })
    .where(eq(toolCall.id, id))
    .run();
}

/** A human answers a pending call. Returns false when it no longer waits. */
export function decideCall(
  db: Database,
  input: { id: string; allow: boolean; userId: string; reason?: string },
): boolean {
  const reason = input.reason?.trim();
  const row = callOf(db, input.id);
  const locale = row ? localeOf(db, row.threadId) : defaultLocale;
  const refusal = reason
    ? translate(locale, "runs:model.refusedByHumanReason", { reason })
    : translate(locale, "runs:model.refusedByHuman");
  const changed = db
    .update(toolCall)
    .set({
      status: input.allow ? "running" : "denied",
      decidedBy: input.userId,
      ...(!input.allow && {
        resultText: refusal,
        displayText: refusal,
        endedAt: new Date(),
      }),
    })
    .where(and(eq(toolCall.id, input.id), eq(toolCall.status, "pending")))
    .run();
  return changed.changes === 1;
}

export function callOf(db: Database, id: string): Row | undefined {
  return db.select().from(toolCall).where(eq(toolCall.id, id)).get();
}

export function runCalls(db: Database, runId: string): Row[] {
  return db
    .select()
    .from(toolCall)
    .where(eq(toolCall.runId, runId))
    .orderBy(asc(toolCall.id))
    .all();
}

export function callsByModelId(
  db: Database,
  runId: string,
  callIds: string[],
): Row[] {
  if (callIds.length === 0) return [];
  return db
    .select()
    .from(toolCall)
    .where(and(eq(toolCall.runId, runId), inArray(toolCall.callId, callIds)))
    .all();
}

/**
 * At startup: a sub-agent died with the server, so what it asked for is
 * dropped. Returns true when the run had one waiting on a human.
 */
export function dropDelegatedCalls(db: Database, runId: string): boolean {
  const orphans = runCalls(db, runId).filter(
    (row) => row.parentId !== null && row.status === "pending",
  );
  for (const row of orphans) {
    const text = translate(
      localeOf(db, row.threadId),
      "runs:model.interruptedByRestart",
    );
    db.update(toolCall)
      .set({
        status: "denied",
        resultText: text,
        displayText: text,
        endedAt: new Date(),
      })
      .where(eq(toolCall.id, row.id))
      .run();
  }
  return orphans.length > 0;
}

/** At startup: a call cut short by a restart did not finish. */
export function interruptCalls(db: Database, runId: string): void {
  const row = db
    .select({ threadId: run.threadId })
    .from(run)
    .where(eq(run.id, runId))
    .get();
  const text = translate(
    row ? localeOf(db, row.threadId) : defaultLocale,
    "runs:model.interruptedByRestart",
  );
  db.update(toolCall)
    .set({
      status: "error",
      resultText: text,
      displayText: text,
      endedAt: new Date(),
    })
    .where(and(eq(toolCall.runId, runId), eq(toolCall.status, "running")))
    .run();
}

export function threadToolCalls(db: Database, threadId: string): ToolCall[] {
  const rows = db
    .select()
    .from(toolCall)
    .where(eq(toolCall.threadId, threadId))
    .orderBy(asc(toolCall.id))
    .all();
  if (rows.length === 0) return [];
  const { workspace } = threadContext(db, threadId);
  const servers = serverTools(db, workspace.id);
  const targets = providerTargets(db, workspace.id);
  return rows.map((row) => ({
    id: row.id,
    runId: row.runId,
    ...(row.parentId !== null && { parentId: row.parentId }),
    toolName: row.toolName,
    summary: row.summary,
    input: shownInput(row.inputJson),
    source:
      row.toolName === delegateToolName
        ? delegateSource(row.inputJson, targets)
        : sourceOf(row.toolName, servers),
    status: row.status,
    output: row.displayText,
    ...(row.status === "pending" && {
      confirmation: confirmationOf(row)?.message,
    }),
    ...(row.status === "pending" &&
      row.guardReason !== null && { guard: row.guardReason }),
    ...(row.askFrom === "role" && { role: roleStateOf(db, row) }),
    exitCode: row.exitCode,
    startedAt: row.startedAt.toISOString(),
    endedAt: row.endedAt?.toISOString() ?? null,
  }));
}
