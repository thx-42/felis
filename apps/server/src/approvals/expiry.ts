import { and, eq } from "drizzle-orm";
import { recordChange } from "../activity/record.ts";
import { toolCall } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { unfinishedOf } from "../runs/decisions.ts";
import type { ExecuteDeps } from "../runs/execute.ts";
import { jobOf } from "../runs/job.ts";
import { decideCall } from "../runs/tool-calls.ts";
import { toolTouched } from "../runs/touched.ts";
import { askerOf, dayMs, noDeciderFor, roleAskDays } from "./votes.ts";

/**
 * Refuses the role asks nobody answered in time, or nobody may decide any
 * more, writes it in the log, and
 * lets their runs go on without them. Returns how many it refused.
 */
export function expireRoleAsks(
  deps: ExecuteDeps,
  resume: (runId: string) => void,
  now = Date.now(),
): number {
  const { db } = deps;
  const before = new Date(now - roleAskDays * dayMs);
  const asks = db
    .select()
    .from(toolCall)
    .where(and(eq(toolCall.status, "pending"), eq(toolCall.askFrom, "role")))
    .all();
  const runs = new Set<string>();
  let refusedCount = 0;
  for (const row of asks) {
    const job = jobOf(db, row.runId);
    const expired = row.startedAt < before;
    // Nobody left to decide it (rights taken back): refused, not left a week.
    const alone = !expired && noDeciderFor(db, job);
    if (!expired && !alone) continue;
    refusedCount += 1;
    const locale = workspaceLocale(db, job.workspaceId);
    const reason = expired
      ? translate(locale, "runs:model.roleAskExpired", { days: roleAskDays })
      : translate(locale, "runs:model.roleNoDeciderLeft");
    const refused = { id: row.id, allow: false, userId: "", reason };
    if (!decideCall(db, refused)) continue;
    toolTouched(deps, job, row.id);
    recordChange(db, deps.registry, {
      workspaceId: job.workspaceId,
      agentMemberId: job.agentMemberId,
      forMemberId: askerOf(db, row.id),
      kind: "approval",
      objectType: "toolCall",
      objectId: row.id,
      summaryKey: expired ? "approvalExpired" : "approvalRefused",
      summaryParams: { summary: row.summary },
      allowedBy: null,
      toolCallId: row.id,
    });
    deps.notify(job.workspaceId);
    runs.add(row.runId);
  }
  for (const runId of runs) {
    if (unfinishedOf(db, runId).length === 0) resume(runId);
  }
  return refusedCount;
}
