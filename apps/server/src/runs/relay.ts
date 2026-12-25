import type { AgentHeader, ModelChoice } from "@felis/shared";
import { APICallError, RetryError } from "ai";
import { and, eq } from "drizzle-orm";
import { homeOf } from "../agents/seat.ts";
import type { Database } from "../db/database.ts";
import { provider, run, toolCall } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { accountFor, payerIn } from "../providers/account.ts";
import { aiSettingsOf } from "../providers/ai-settings.ts";
import { monthTokens } from "../providers/token-cap.ts";
import { runText } from "./journal.ts";

/** After this long, an account said to be full is tried again. */
const retryMs = 15 * 60_000;

type ProviderRow = typeof provider.$inferSelect;
type Turn = { runId: string; agentMemberId: string; threadId: string };

/** The accounts that refused a turn, until when. Lost on restart: asked again. */
const fullUntil = new Map<string, number>();

export function markFull(providerId: string, now = Date.now()): void {
  fullUntil.set(providerId, now + retryMs);
}

/** The space changed its limits: every account is asked again. */
export function forgetFull(): void {
  fullUntil.clear();
}

function isFull(db: Database, row: ProviderRow, now: Date): boolean {
  if ((fullUntil.get(row.id) ?? 0) > now.getTime()) return true;
  if (row.monthlyTokenCap === null) return false;
  const used = monthTokens(db, row.id, now);
  return used.inputTokens + used.outputTokens >= row.monthlyTokenCap;
}

/** The refusal of an account that has nothing left, and not a passing trouble. */
export function saysFull(error: unknown): boolean {
  const cause = RetryError.isInstance(error) ? error.lastError : error;
  if (cause instanceof AppError) {
    return cause.code === "QUOTA_REACHED" || cause.code === "SPEND_CAP";
  }
  return (
    APICallError.isInstance(cause) &&
    (cause.statusCode === 402 || cause.statusCode === 429)
  );
}

/** Nothing said and nothing done yet: the turn may start over elsewhere. */
export function untouched(db: Database, runId: string): boolean {
  if (runText(db, runId) !== "") return false;
  const call = db
    .select({ id: toolCall.id })
    .from(toolCall)
    .where(eq(toolCall.runId, runId))
    .get();
  return call === undefined;
}

/**
 * The account a turn answers with: the agent's own, or when it is full the
 * first of its space's relays that is not and that may pay in this
 * conversation. A turn already started stays where it is as long as it can.
 */
export function relayed(
  db: Database,
  turn: Turn,
  header: AgentHeader,
  now = new Date(),
): AgentHeader {
  const workspaceId = homeOf(db, turn.agentMemberId);
  const { relay } = aiSettingsOf(db, workspaceId);
  if (relay.length === 0) return header;
  const own = { provider: header.provider, model: header.model };
  const others = relay.filter((one) => one.provider !== own.provider);
  const rows = db
    .select()
    .from(provider)
    .where(eq(provider.workspaceId, workspaceId))
    .all();
  const open = (choice: ModelChoice) => {
    const row = rows.find((one) => one.name === choice.provider);
    if (!row || isFull(db, row, now)) return false;
    return choice === own || mayPay(db, row, turn.threadId);
  };
  const started = startedWith(db, turn.runId, rows);
  const line = [own, ...others];
  const current = line.find((one) => one.provider === started);
  const chosen = current && open(current) ? current : line.find(open);
  // Every account is full: the agent's own says so, and until when.
  if (!chosen || chosen === own) return header;
  // An effort is chosen for a model: another one keeps its default.
  const { effort: _effort, effortMax: _max, ...rest } = header;
  return { ...rest, ...chosen };
}

function startedWith(
  db: Database,
  runId: string,
  rows: readonly ProviderRow[],
): string | undefined {
  const row = db
    .select({ providerId: run.providerId })
    .from(run)
    .where(and(eq(run.id, runId)))
    .get();
  return rows.find((one) => one.id === row?.providerId)?.name;
}

/** A lent account serves whom its owner said: never a relay for the others. */
function mayPay(db: Database, row: ProviderRow, threadId: string): boolean {
  try {
    accountFor(db, row, payerIn(db, threadId));
    return true;
  } catch (error) {
    if (error instanceof AppError) return false;
    throw error;
  }
}
