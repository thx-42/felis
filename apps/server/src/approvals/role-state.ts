import type { ToolCall } from "@felis/shared";
import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { approvalVote, type toolCall } from "../db/schema.ts";
import { requesterOf } from "../roles/requester-of.ts";
import { jobOf } from "../runs/job.ts";
import { approversOf, askerOf } from "./votes.ts";

type Row = typeof toolCall.$inferSelect;

/** Who decides a pending role's ask, who answered, and the yes so far (D-298). */
export function roleStateOf(
  db: Database,
  row: Row,
): NonNullable<ToolCall["role"]> | undefined {
  if (row.askFrom !== "role" || row.status !== "pending") return undefined;
  const job = jobOf(db, row.runId);
  const forThem = requesterOf(db, job)?.forThem;
  const askerMemberId = askerOf(db, row.id);
  const deciders = approversOf(db, job.workspaceId, askerMemberId);
  const votes = db
    .select()
    .from(approvalVote)
    .where(eq(approvalVote.toolCallId, row.id))
    .all()
    .filter((one) => deciders.includes(one.memberId));
  return {
    mode: forThem && forThem !== "owner" ? forThem.decide : "first",
    askerMemberId,
    deciders,
    voted: votes.map((one) => one.memberId),
    yes: votes.filter((one) => one.decision === "allow").length,
  };
}
