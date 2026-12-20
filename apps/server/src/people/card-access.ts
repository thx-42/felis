import { hasRight } from "@felis/shared";
import type { Database } from "../db/database.ts";
import type { card } from "../db/schema.ts";
import { currentRequester } from "../permissions/requester.ts";
import { readRoleBook } from "../roles/role-book.ts";

type Card = typeof card.$inferSelect;

/**
 * Who reads cards: a member's seat, or everyone ("all") for the owner, an
 * admin, and the agents that work for nobody (D-299).
 */
export type CardViewer = { memberId: string } | "all";

/** The owner and those whose roles manage the workspace see every card. */
export function isPeopleAdmin(
  db: Database,
  workspaceId: string,
  memberId: string,
): boolean {
  const book = readRoleBook(db, workspaceId);
  return hasRight(book, memberId, "workspace");
}

/** A human reading cards: every one if admin, else as themselves. */
export function viewerOf(
  db: Database,
  workspaceId: string,
  memberId: string,
): CardViewer {
  return isPeopleAdmin(db, workspaceId, memberId) ? "all" : { memberId };
}

/**
 * An agent reads cards as the one it works for in this run (D-297): the
 * owner and nobody (a workflow, a personal agent) see them all.
 */
export function agentViewer(db: Database, workspaceId: string): CardViewer {
  const requester = currentRequester();
  if (!requester || requester.forThem === "owner") return "all";
  return viewerOf(db, workspaceId, requester.memberId);
}

/**
 * One sees one's own card, and the cards born from one's own data; nobody
 * else's. Admins see all.
 */
export function maySeeCard(viewer: CardViewer, row: Card): boolean {
  if (viewer === "all") return true;
  if (row.kind === "member") return row.memberId === viewer.memberId;
  return row.ownerMemberId === viewer.memberId;
}
