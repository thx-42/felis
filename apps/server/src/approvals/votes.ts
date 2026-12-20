import { hasRight } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { approvalVote, member, run, toolCall } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { readRoleBook } from "../roles/role-book.ts";

/**
 * Who decides an ask a role wanted a yes for (D-298): the workspace's owner
 * and the humans whose roles manage the workspace, never the asker.
 */
export function approversOf(
  db: Database,
  workspaceId: string,
  askerMemberId: string | null,
): string[] {
  const book = readRoleBook(db, workspaceId);
  return book.members
    .filter((one) => !one.agent && one.id !== askerMemberId)
    .filter((one) => hasRight(book, one.id, "workspace"))
    .map((one) => one.id);
}

/** The asker of a call: whom its run works for. */
export function askerOf(db: Database, toolCallId: string): string | null {
  return (
    db
      .select({ asker: run.requesterMemberId })
      .from(toolCall)
      .innerJoin(run, eq(run.id, toolCall.runId))
      .where(eq(toolCall.id, toolCallId))
      .get()?.asker ?? null
  );
}

/** Nobody may decide a role's ask in this run: it is refused at once. */
export function noDeciderFor(
  db: Database,
  job: { runId: string; workspaceId: string },
): boolean {
  const asker =
    db
      .select({ asker: run.requesterMemberId })
      .from(run)
      .where(eq(run.id, job.runId))
      .get()?.asker ?? null;
  return approversOf(db, job.workspaceId, asker).length === 0;
}

/** The seat of an account in a workspace. */
export function seatOf(db: Database, workspaceId: string, userId: string) {
  return db
    .select({ id: member.id })
    .from(member)
    .where(and(eq(member.workspaceId, workspaceId), eq(member.userId, userId)))
    .get()?.id;
}

/** Whether this account may decide an ask of this asker's role. */
export function mayDecideForRole(
  db: Database,
  workspaceId: string,
  userId: string,
  askerMemberId: string | null,
): boolean {
  const seat = seatOf(db, workspaceId, userId);
  return !!seat && approversOf(db, workspaceId, askerMemberId).includes(seat);
}

/** A yes counted toward a role's ask that still needs others' (D-298). */
export type Counted = { yes: number; of: number };

export type Tally =
  | { closed: false; yes: number; of: number }
  | { closed: true; allow: boolean };

type Vote = {
  toolCallId: string;
  memberId: string;
  allow: boolean;
  mode: "first" | "all";
  approvers: readonly string[];
};

/** Who said yes so far, among those who still decide. */
export function yesCount(
  db: Database,
  toolCallId: string,
  approvers: readonly string[],
) {
  return db
    .select({
      memberId: approvalVote.memberId,
      decision: approvalVote.decision,
    })
    .from(approvalVote)
    .where(eq(approvalVote.toolCallId, toolCallId))
    .all()
    .filter((one) => one.decision === "allow")
    .filter((one) => approvers.includes(one.memberId)).length;
}

/**
 * Records one answer, at once with what it closes: two answers at the same
 * moment never decide twice. The first closes in "first"; in "all", one no
 * closes, or the last yes.
 */
export function castVote(db: Database, vote: Vote): Tally {
  return db.transaction(() => {
    const call = db
      .select({ status: toolCall.status })
      .from(toolCall)
      .where(eq(toolCall.id, vote.toolCallId))
      .get();
    if (call?.status !== "pending") {
      throw new AppError("ALREADY_DECIDED", "runs:errors.alreadyDecided");
    }
    const inserted = db
      .insert(approvalVote)
      .values({
        toolCallId: vote.toolCallId,
        memberId: vote.memberId,
        decision: vote.allow ? "allow" : "deny",
        at: new Date(),
      })
      .onConflictDoNothing()
      .run();
    if (inserted.changes === 0) {
      throw new AppError("ALREADY_DECIDED", "runs:errors.alreadyVoted");
    }
    if (!vote.allow) return { closed: true, allow: false };
    if (vote.mode === "first") return { closed: true, allow: true };
    const yes = yesCount(db, vote.toolCallId, vote.approvers);
    if (yes >= vote.approvers.length) return { closed: true, allow: true };
    return { closed: false, yes, of: vote.approvers.length };
  });
}
