import { mergeForThem, rolesOf } from "@felis/shared";
import { eq } from "drizzle-orm";
import { ownerOfMember } from "../agents/personal-guard.ts";
import type { Database } from "../db/database.ts";
import { run } from "../db/schema.ts";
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
  if (book.members.find((one) => one.id === asked)?.agent) return undefined;
  return { memberId: asked, forThem: forThemOf(db, job.workspaceId, asked) };
}

/** What a human's roles let agents do for them in a workspace (D-297). */
export function forThemOf(
  db: Database,
  workspaceId: string,
  memberId: string,
): Requester["forThem"] {
  const book = readRoleBook(db, workspaceId);
  const seat = book.members.find((one) => one.id === memberId);
  if (!seat) return mergeForThem([]);
  if (seat.owner) return "owner";
  const roles = rolesOf(book, memberId).filter((role) => !role.team);
  return mergeForThem(roles.map((role) => role.forThem));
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
