import {
  type Locale,
  type WorkflowGraph,
  workflowDestinationSchema,
} from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { writersIn } from "../chat/access.ts";
import type { Database } from "../db/database.ts";
import { agent, member, thread, workflow } from "../db/schema.ts";
import { enteredRun } from "../guard/entered.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { authorize } from "../permissions/authorize.ts";
import { planningIn } from "../runs/plan.ts";
import { workspaceIssues } from "./workflow-checks.ts";

export function moveOutputInputFor(locale: Locale) {
  return z.object({
    workflowId: z.string().min(1).max(64),
    nodeId: z
      .string()
      .min(1)
      .max(40)
      .describe(translate(locale, "runs:tools.moveOutputNode")),
    destination: workflowDestinationSchema,
  });
}

type Where = {
  db: Database;
  workspaceId: string;
  agentMemberId: string;
  runId: string;
  threadId: string;
};
type Answer = { text: string; failed: boolean };

function ownHandle(db: Database, memberId: string): string | undefined {
  return db
    .select({ handle: agent.handle })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(eq(member.id, memberId))
    .get()?.handle;
}

const fail = (text: string): Answer => ({ text, failed: true });

/**
 * Sends a workflow's message elsewhere, on a human's word: only a message the
 * agent writes itself, to a place that exists and where it may write.
 */
export function moveOutputTool(where: Where, input: unknown): Answer {
  const { db, workspaceId, agentMemberId } = where;
  const locale = workspaceLocale(db, workspaceId);
  const self = { actorMemberId: agentMemberId, targetMemberId: agentMemberId };
  const humanAsked = !enteredRun(db, where).noHuman;
  const planning = planningIn(db, where.threadId);
  const move = { ...self, action: "workflow.move" as const };
  if (authorize({ ...move, humanAsked, planning }) !== "allow") {
    return fail(translate(locale, "runs:model.workflow.moveNeedsHuman"));
  }
  const { workflowId, nodeId, destination } =
    moveOutputInputFor(locale).parse(input);
  const row = db
    .select()
    .from(workflow)
    .where(
      and(eq(workflow.id, workflowId), eq(workflow.workspaceId, workspaceId)),
    )
    .get();
  const handle = ownHandle(db, agentMemberId);
  const node = row?.graph.nodes.find((entry) => entry.id === nodeId);
  if (
    !row ||
    node?.type !== "message" ||
    node.config.agent !== handle ||
    !handle
  ) {
    return fail(
      translate(locale, "runs:model.workflow.notOwnMessage", { nodeId }),
    );
  }
  const moved = {
    ...node,
    config: {
      ...node.config,
      destination,
      moved: { by: handle, at: new Date().toISOString() },
    },
  };
  const graph: WorkflowGraph = {
    ...row.graph,
    nodes: row.graph.nodes.map((entry) =>
      entry.id === nodeId ? moved : entry,
    ),
  };
  const issues = workspaceIssues(db, workspaceId, graph, locale);
  if (issues.length > 0) return fail(issues.join("\n"));
  if (
    destination.kind === "room" &&
    !inRoom(db, destination.roomId, agentMemberId)
  ) {
    return fail(translate(locale, "runs:model.workflow.notInRoom"));
  }
  // The human who last saved it stays its owner: an agent node works with them.
  db.update(workflow)
    .set({ graph, updatedAt: new Date() })
    .where(eq(workflow.id, row.id))
    .run();
  return {
    text: translate(locale, "runs:model.workflow.moved", { name: row.name }),
    failed: false,
  };
}

/** Whether the agent may write in the room's main thread. */
function inRoom(db: Database, roomId: string, memberId: string): boolean {
  const main = db
    .select({ id: thread.id })
    .from(thread)
    .where(and(eq(thread.channelId, roomId), eq(thread.isMain, true)))
    .get();
  return main ? writersIn(db, main.id, [memberId]).length > 0 : false;
}
