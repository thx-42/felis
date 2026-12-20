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

/** Nothing to ask: a known deadline it is sure of, or none at all. */
export function canTakeOn(
  row: Pick<FollowUpRow, "question" | "dueDate" | "dueConfidence">,
): boolean {
  if (row.question !== null) return false;
  return row.dueDate === null || row.dueConfidence >= sureEnough;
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
