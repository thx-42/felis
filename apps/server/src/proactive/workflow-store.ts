import type { SaveWorkflow, WorkflowGraph } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { calendarFire, workflow, workflowProposal } from "../db/schema.ts";
import { workspaceTimezone } from "../db/workspace-timezone.ts";
import { AppError } from "../errors.ts";
import { nextCronTime } from "./schedule-times.ts";
import { removeSchedules, setCronSchedule } from "./scheduler.ts";

export function workflowIn(db: Database, workspaceId: string, id: string) {
  const row = db
    .select()
    .from(workflow)
    .where(and(eq(workflow.id, id), eq(workflow.workspaceId, workspaceId)))
    .get();
  if (!row) throw new AppError("NOT_FOUND", "runs:errors.workflowNotFound");
  return row;
}

/** The schedule entries of a workflow: one per timed trigger, while active. */
function syncSchedules(
  db: Database,
  row: {
    id: string;
    workspaceId: string;
    active: boolean;
    graph: WorkflowGraph;
  },
  now: Date,
): void {
  removeSchedules(db, { kind: "workflow", refId: row.id });
  if (!row.active) return;
  const timezone = workspaceTimezone(db, row.workspaceId);
  for (const node of row.graph.nodes) {
    if (node.type !== "schedule") continue;
    setCronSchedule(db, {
      workspaceId: row.workspaceId,
      kind: "workflow",
      refId: row.id,
      nodeId: node.id,
      cron: node.config.cron,
      timezone,
      now,
    });
  }
}

/** Creates (no id) or replaces a workflow, then follows its timed triggers. */
export function saveWorkflow(
  db: Database,
  input: { workspaceId: string; id?: string | undefined; memberId: string },
  data: SaveWorkflow,
  now: Date,
) {
  const id = input.id ?? newId();
  const { baseUpdatedAt, ...saved } = data;
  const fields = {
    ...saved,
    updatedByMemberId: input.memberId,
    updatedAt: now,
  };
  // Checked before writing: a refused workflow must not be half saved.
  const timezone = workspaceTimezone(db, input.workspaceId);
  for (const node of data.graph.nodes) {
    if (node.type === "schedule") nextCronTime(node.config.cron, timezone, now);
  }
  if (input.id) {
    const current = workflowIn(db, input.workspaceId, id);
    // Two edits from the same version: the later one would undo the other.
    if (
      baseUpdatedAt !== undefined &&
      current.updatedAt.toISOString() !== baseUpdatedAt
    ) {
      throw new AppError("WORKFLOW_STALE", "runs:errors.workflowStale");
    }
    db.update(workflow).set(fields).where(eq(workflow.id, id)).run();
  } else {
    db.insert(workflow)
      .values({ id, workspaceId: input.workspaceId, createdAt: now, ...fields })
      .run();
  }
  const row = workflowIn(db, input.workspaceId, id);
  syncSchedules(db, row, now);
  return row;
}

export function deleteWorkflow(db: Database, workspaceId: string, id: string) {
  workflowIn(db, workspaceId, id);
  removeSchedules(db, { kind: "workflow", refId: id });
  db.delete(calendarFire).where(eq(calendarFire.workflowId, id)).run();
  db.delete(workflow).where(eq(workflow.id, id)).run();
}

export function pendingProposal(db: Database, workspaceId: string, id: string) {
  const row = db
    .select()
    .from(workflowProposal)
    .where(
      and(
        eq(workflowProposal.id, id),
        eq(workflowProposal.workspaceId, workspaceId),
        eq(workflowProposal.status, "pending"),
      ),
    )
    .get();
  if (!row) throw new AppError("NOT_FOUND", "runs:errors.proposalNotFound");
  return row;
}

/** A human's decision on a proposal: accepting saves it as the workflow. */
export function decideProposal(
  db: Database,
  input: { workspaceId: string; proposalId: string; memberId: string },
  accepted: boolean,
  now: Date,
) {
  const proposal = pendingProposal(db, input.workspaceId, input.proposalId);
  // Edited since the agent drew it: accepting would undo that edit.
  if (accepted && proposal.workflowId !== null) {
    const current = workflowIn(db, input.workspaceId, proposal.workflowId);
    if (current.updatedAt > proposal.createdAt) {
      throw new AppError("WORKFLOW_STALE", "runs:errors.proposalStale");
    }
  }
  const saved = accepted
    ? saveWorkflow(
        db,
        { ...input, id: proposal.workflowId ?? undefined },
        {
          name: proposal.name,
          description: proposal.description,
          graph: proposal.graph,
          active: true,
        },
        now,
      )
    : undefined;
  db.update(workflowProposal)
    .set({
      status: accepted ? "accepted" : "declined",
      workflowId: saved?.id ?? proposal.workflowId,
      decidedByMemberId: input.memberId,
      decidedAt: now,
    })
    .where(eq(workflowProposal.id, proposal.id))
    .run();
  return saved;
}
