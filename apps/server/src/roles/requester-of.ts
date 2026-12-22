import { mergeForThem, rolesOf } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { ownerOfMember } from "../agents/personal-guard.ts";
import type { Database } from "../db/database.ts";
import { member, run } from "../db/schema.ts";
import { forRequester, type Requester } from "../permissions/requester.ts";
import { readRoleBook } from "./role-book.ts";

/**
 * Who a run works for and what their roles let the agent do for them (D-297).
 * None when no human asked (a workflow, a heartbeat), or when a personal agent
 * works for its own owner. When a personal agent answers someone else, their
 * workspace roles still apply.
 */
export function requesterOf(
  db: Database,
  job: { runId: string; workspaceId: string; agentMemberId: string },
): Requester | undefined {
  const row = db
    .select({
      memberId: run.requesterMemberId,
      userId: run.requesterUserId,
    })
    .from(run)
    .where(eq(run.id, job.runId))
    .get();
  const owner = ownerOfMember(db, job.agentMemberId);
  if (owner !== null && (row?.userId === owner || !row?.memberId)) {
    return undefined;
  }
  const asked = row?.memberId;
  if (!asked) return undefined;
  const book = readRoleBook(db, job.workspaceId);
  const seat = book.members.find((one) => one.id === asked);
  if (seat?.agent) return undefined;
  if (!seat) return { memberId: asked, forThem: mergeForThem([]) };
  if (seat.owner) return { memberId: asked, forThem: "owner" };
  const roles = rolesOf(book, asked).filter((role) => !role.team);
  return {
    memberId: asked,
    forThem: mergeForThem(roles.map((role) => role.forThem)),
  };
}

/** Whether this account owns the workspace: who decides for a role (D-297). */
export function ownsWorkspace(
  db: Database,
  workspaceId: string,
  userId: string,
): boolean {
  const row = db
    .select({ role: member.role })
    .from(member)
    .where(and(eq(member.workspaceId, workspaceId), eq(member.userId, userId)))
    .get();
  return row?.role === "owner";
}

/**
 * Runs `work` for the run's requester, read again from the database: a call
 * that comes back through a shared process (a CLI, a sub-agent) never carries
 * another run's requester (D-297).
 */
export function asRequesterOf<T>(
  db: Database,
  job: { runId: string; workspaceId: string; agentMemberId: string },
  work: () => T,
): T {
  return forRequester(requesterOf(db, job), work);
}
