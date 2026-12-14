import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { member, orgPlace, roleMember } from "../db/schema.ts";
import { setPlace } from "./org-store.ts";

/**
 * Takes a retired agent out of every chart: its group passes to the next in
 * line, and who answered to it answers to whom it answered to (D-240).
 */
export function leaveOrg(db: Database, agentId: string): void {
  const seats = db
    .select({ id: member.id, workspaceId: member.workspaceId })
    .from(member)
    .where(eq(member.agentId, agentId))
    .all();
  db.transaction(() => {
    for (const seat of seats) {
      db.delete(roleMember).where(eq(roleMember.memberId, seat.id)).run();
      const boss =
        db
          .select({ id: orgPlace.reportsToMemberId })
          .from(orgPlace)
          .where(eq(orgPlace.memberId, seat.id))
          .get()?.id ?? null;
      setPlace(db, seat.workspaceId, seat.id, {
        reportsTo: null,
        groupId: null,
      });
      const reports = db
        .select({ id: orgPlace.memberId, groupId: orgPlace.groupId })
        .from(orgPlace)
        .where(eq(orgPlace.reportsToMemberId, seat.id))
        .all();
      for (const report of reports) {
        setPlace(db, seat.workspaceId, report.id, {
          reportsTo: boss,
          groupId: report.groupId,
        });
      }
    }
  });
}
