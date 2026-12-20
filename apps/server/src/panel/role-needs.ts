import { and, eq } from "drizzle-orm";
import { roleStateOf } from "../approvals/role-state.ts";
import type { Database } from "../db/database.ts";
import { member, run, toolCall } from "../db/schema.ts";

type Seat = typeof member.$inferSelect;

/**
 * The role asks this seat decides and has not answered yet (D-298): they wait
 * on Today even when the conversation they came from is not the reader's.
 */
export function roleAsksFor(db: Database, seat: Seat) {
  return db
    .select({ call: toolCall, row: run })
    .from(toolCall)
    .innerJoin(run, eq(run.id, toolCall.runId))
    .innerJoin(member, eq(member.id, run.agentMemberId))
    .where(
      and(
        eq(member.workspaceId, seat.workspaceId),
        eq(toolCall.status, "pending"),
        eq(toolCall.askFrom, "role"),
      ),
    )
    .all()
    .filter(({ call }) => {
      const state = roleStateOf(db, call);
      return (
        state?.deciders.includes(seat.id) && !state.voted.includes(seat.id)
      );
    });
}
