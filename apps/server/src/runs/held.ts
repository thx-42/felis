import type { Delivery, Locale } from "@felis/shared";
import { and, asc, eq, isNotNull, isNull } from "drizzle-orm";
import { maySteer } from "../agents/personal-guard.ts";
import type { Database } from "../db/database.ts";
import { message, run } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { memberHandles } from "./member-handles.ts";

type Row = typeof message.$inferSelect;

/** The run a message sent now would reach: one still at work, not waiting. */
export function workingRun(
  db: Database,
  runId: string | undefined,
): string | undefined {
  if (runId === undefined) return undefined;
  const row = db
    .select({ status: run.status })
    .from(run)
    .where(eq(run.id, runId))
    .get();
  return row?.status === "running" ? runId : undefined;
}

function unread(db: Database, runId: string, delivery?: Delivery): Row[] {
  return db
    .select()
    .from(message)
    .where(
      and(
        eq(message.duringRunId, runId),
        isNull(message.deliveredAt),
        ...(delivery ? [eq(message.delivery, delivery)] : []),
      ),
    )
    .orderBy(asc(message.id))
    .all();
}

function markRead(db: Database, rows: Row[]): void {
  const at = new Date();
  for (const row of rows) {
    db.update(message)
      .set({ deliveredAt: at })
      .where(eq(message.id, row.id))
      .run();
  }
}

/** Whether any "now" steering message is waiting to be read by this run. */
export function hasSteers(db: Database, runId: string): boolean {
  return unread(db, runId, "now").length > 0;
}

/**
 * The messages sent "now" while the run worked and not read yet, as the agent
 * reads them; they count as read from then on.
 */
export function takeSteers(
  db: Database,
  input: { runId: string; workspaceId: string; locale: Locale },
): string | undefined {
  const rows = unread(db, input.runId, "now");
  if (rows.length === 0) return undefined;
  markRead(db, rows);
  const handles = memberHandles(db, input.workspaceId);
  const lines = rows.map((row) =>
    translate(input.locale, "runs:prompt.message", {
      author:
        handles.get(row.authorMemberId)?.handle ??
        translate(input.locale, "runs:prompt.unknownAuthor"),
      body: row.bodyMd,
    }),
  );
  return [translate(input.locale, "runs:prompt.steer"), ...lines].join("\n\n");
}

/**
 * Lets go of what waited for the run's end: the next run reads it in the
 * thread. True when the run left a message unread, which then needs an answer.
 */
export function releaseHeld(db: Database, runId: string): boolean {
  const rows = unread(db, runId);
  markRead(db, rows);
  return rows.length > 0;
}

/** A waiting message its author sends now: the run reads it at its next step. */
export function sendNow(
  db: Database,
  input: { messageId: string; authorMemberId: string; userId: string },
): boolean {
  const during = db
    .select({ runId: message.duringRunId })
    .from(message)
    .where(eq(message.id, input.messageId))
    .get()?.runId;
  // Someone else's message keeps waiting for its own answer (D-229).
  if (during && !maySteer(db, during, input.userId)) return false;
  const changed = db
    .update(message)
    .set({ delivery: "now" })
    .where(
      and(
        eq(message.id, input.messageId),
        eq(message.authorMemberId, input.authorMemberId),
        isNotNull(message.duringRunId),
        isNull(message.deliveredAt),
      ),
    )
    .run();
  return changed.changes > 0;
}
