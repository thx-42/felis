import type { FollowUpRow } from "./store.ts";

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

/**
 * An old paper calls for nothing any more: importing years of files must not
 * propose to answer them. A deadline still ahead keeps it.
 */
export function isStaleFollowUp(
  due: string | null,
  documentDate: string | null,
): boolean {
  if (!isValidDueDate(documentDate)) return false;
  if (isValidDueDate(due) && due >= new Date().toISOString().slice(0, 10))
    return false;
  const limit = new Date();
  limit.setUTCFullYear(limit.getUTCFullYear() - 1);
  return documentDate < limit.toISOString().slice(0, 10);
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
