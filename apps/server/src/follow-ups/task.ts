import { eq } from "drizzle-orm";
import { boardsOf } from "../board/board-boards.ts";
import { createCard } from "../board/board-cards.ts";
import { columnsOf } from "../board/board-columns.ts";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { followUp, schedule } from "../db/schema.ts";
import { workspaceTimezone } from "../db/workspace-timezone.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { documentNameOf } from "./events.ts";
import type { FollowUpRow } from "./store.ts";
import { localTime } from "./times.ts";

/** How sure the agent must be of a deadline to take the task on alone (D-307). */
export const sureEnough = 80;
/** Days before the deadline the agent is woken to work on it. */
const daysAhead = 3;

/** The fields that say whether there is a concrete obligation to act on. */
export type FollowUpGrounding = Pick<
  FollowUpRow,
  "question" | "dueDate" | "dueConfidence" | "replyTo"
>;

/** A real calendar day (YYYY-MM-DD), not only a string shaped like one. */
export function isValidDueDate(due: string | null): due is string {
  if (due === null || !/^\d{4}-\d{2}-\d{2}$/.test(due)) return false;
  const date = new Date(`${due}T00:00:00.000Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === due
  );
}

/** A question the person can actually answer. */
function hasQuestion(question: string | null): boolean {
  return question !== null && question.trim() !== "";
}

function hasReplyAddress(row: FollowUpGrounding): boolean {
  return row.replyTo !== null && row.replyTo.trim() !== "";
}

/** An upcoming deadline with some confidence, not a quoted past date. */
function hasUpcomingDue(row: FollowUpGrounding): boolean {
  return (
    isValidDueDate(row.dueDate) &&
    row.dueDate >= new Date().toISOString().slice(0, 10) &&
    row.dueConfidence > 0
  );
}

/**
 * A follow-up must rest on a concrete question, a valid upcoming deadline or
 * a reply address (evidence of an obligation); empty readings are dropped.
 */
export function isGroundedFollowUp(row: FollowUpGrounding): boolean {
  return (
    hasQuestion(row.question) || hasUpcomingDue(row) || hasReplyAddress(row)
  );
}

/**
 * Nothing to ask, and a real deadline it is sure of, or a reply address to
 * act on: only then may the reading agent take the task on alone (D-307).
 */
export function canTakeOn(row: FollowUpGrounding): boolean {
  if (hasQuestion(row.question) || !isGroundedFollowUp(row)) return false;
  if (row.dueDate === null) return hasReplyAddress(row);
  return hasUpcomingDue(row) && row.dueConfidence >= sureEnough;
}

/** When to wake the agent: a few days before the deadline, never in the past. */
function wakeAt(db: Database, row: FollowUpRow): Date | null {
  if (row.dueDate === null) return null;
  const timezone = workspaceTimezone(db, row.workspaceId);
  const due = localTime(row.dueDate, 9, timezone);
  const ahead = new Date(due.getTime() - daysAhead * 86_400_000);
  const now = new Date();
  return ahead > now ? ahead : due > now ? now : null;
}

/**
 * The reading agent takes the follow-up on: a card for itself in the first
 * column of the workspace's first board, and a wake before the deadline.
 */
export function takeOnFollowUp(db: Database, row: FollowUpRow): string {
  if (!canTakeOn(row)) {
    throw new RangeError("cannot take on an ungrounded follow-up");
  }
  const firstBoard = boardsOf(db, row.workspaceId)[0];
  const column = firstBoard ? columnsOf(db, firstBoard.id)[0] : undefined;
  if (!column)
    throw new Error(`no board column in workspace ${row.workspaceId}`);
  const locale = workspaceLocale(db, row.workspaceId);
  const description = translate(locale, "library:followUp.card", {
    name: documentNameOf(row.docPath),
    path: row.docPath,
    due: row.dueDate ?? translate(locale, "library:followUp.noDue"),
  });
  const { id } = createCard(db, row.workspaceId, row.agentMemberId, {
    columnId: column.id,
    title: row.title,
    description,
    assignees: [{ kind: "member", memberId: row.agentMemberId }],
  });
  db.update(followUp)
    .set({ cardId: id, status: "done", decidedAt: new Date() })
    .where(eq(followUp.id, row.id))
    .run();
  const at = wakeAt(db, row);
  if (at !== null) {
    db.insert(schedule)
      .values({
        id: newId(),
        workspaceId: row.workspaceId,
        kind: "card",
        refId: row.agentMemberId,
        timezone: workspaceTimezone(db, row.workspaceId),
        payload: { cardId: id, reason: "assigned", by: row.agentMemberId },
        nextAt: at,
        createdAt: new Date(),
      })
      .run();
  }
  return id;
}
