import { and, eq, lt } from "drizzle-orm";
import { recordChange } from "../activity/record.ts";
import { toolCall } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { unfinishedOf } from "../runs/decisions.ts";
import type { ExecuteDeps } from "../runs/execute.ts";
import { jobOf } from "../runs/job.ts";
import { decideCall } from "../runs/tool-calls.ts";
import { toolTouched } from "../runs/touched.ts";
import { askerOf } from "./votes.ts";

/** How long a role's ask waits for an answer before it is refused (D-298). */
export const roleAskDays = 7;
const dayMs = 86_400_000;

/**
 * Refuses the role asks nobody answered in time, writes it in the log, and
 * lets their runs go on without them. Returns how many it refused.
 */
export function expireRoleAsks(
  deps: ExecuteDeps,
  resume: (runId: string) => void,
  now = Date.now(),
): number {
  const { db } = deps;
  const stale = db
    .select()
    .from(toolCall)
    .where(
      and(
        eq(toolCall.status, "pending"),
        eq(toolCall.askFrom, "role"),
        lt(toolCall.startedAt, new Date(now - roleAskDays * dayMs)),
      ),
    )
    .all();
  const runs = new Set<string>();
  for (const row of stale) {
    const job = jobOf(db, row.runId);
    const locale = workspaceLocale(db, job.workspaceId);
    const reason = translate(locale, "runs:model.roleAskExpired", {
      days: roleAskDays,
    });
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
      summaryKey: "approvalExpired",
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
  return stale.length;
}
