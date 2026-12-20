import type { Masker } from "../activity/record.ts";
import { recordChange } from "../activity/record.ts";
import type { Database } from "../db/database.ts";
import type { toolCall } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { requesterOf } from "../roles/requester-of.ts";
import type { ExecuteDeps } from "../runs/execute.ts";
import { decideCall } from "../runs/tool-calls.ts";
import {
  approversOf,
  askerOf,
  type Counted,
  castVote,
  seatOf,
  type Tally,
} from "./votes.ts";

type Row = typeof toolCall.$inferSelect;
type Job = { runId: string; workspaceId: string; agentMemberId: string };

/**
 * One answer to an ask a role wanted a yes for (D-298), from someone who may
 * decide it, never its asker. The log keeps the vote, and what it closed;
 * a closing vote also decides the call, in the same transaction.
 */
export function voteForRole(
  deps: { db: Database; registry: Masker },
  input: { userId: string; row: Row; job: Job; allow: boolean },
): Tally {
  const { db } = deps;
  const { row, job, allow } = input;
  const seat = seatOf(db, job.workspaceId, input.userId);
  const asker = askerOf(db, row.id);
  const approvers = approversOf(db, job.workspaceId, asker);
  if (!seat || !approvers.includes(seat)) {
    throw new AppError("FORBIDDEN", "runs:errors.roleDecidesOwner");
  }
  const forThem = requesterOf(db, job)?.forThem;
  const mode = forThem && forThem !== "owner" ? forThem.decide : "first";
  const line = (summaryKey: string) =>
    recordChange(db, deps.registry, {
      workspaceId: job.workspaceId,
      agentMemberId: job.agentMemberId,
      forMemberId: asker,
      kind: "approval",
      objectType: "toolCall",
      objectId: row.id,
      summaryKey,
      summaryParams: { summary: row.summary },
      allowedBy: { type: "approval", memberId: seat },
      toolCallId: row.id,
    });
  // The vote, its log and what it closes are written at once, or not at all.
  return db.transaction(() => {
    const tally = castVote(db, {
      toolCallId: row.id,
      memberId: seat,
      allow,
      mode,
      approvers,
    });
    line(allow ? "approvalYes" : "approvalNo");
    if (!tally.closed) return tally;
    line(tally.allow ? "approvalAllowed" : "approvalRefused");
    const call = { id: row.id, allow: tally.allow, userId: input.userId };
    if (!decideCall(db, call)) {
      throw new AppError("ALREADY_DECIDED", "runs:errors.alreadyDecided");
    }
    return tally;
  });
}

/**
 * What a role's ask now says, once this answer is counted: what it was
 * decided to, or how many said yes while others still must (D-298).
 */
export function answerForRole(
  deps: Pick<ExecuteDeps, "db" | "registry" | "notify" | "notices">,
  input: { userId: string; row: Row; job: Job; decision: { decision: string } },
): "allow" | "deny" | Counted {
  const allow = input.decision.decision !== "deny";
  const tally = voteForRole(deps, { ...input, allow });
  deps.notify(input.job.workspaceId);
  if (!tally.closed) return { yes: tally.yes, of: tally.of };
  deps.notices?.approvalClosed?.(input.row.id, input.userId, tally.allow);
  return tally.allow ? "allow" : "deny";
}
