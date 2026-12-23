import { type Locale, workflowDraftSchema } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { inChannel } from "../chat/access.ts";
import { isRoom } from "../chat/room-kind.ts";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { channel, sensor, workflow, workflowProposal } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { authorize } from "../permissions/authorize.ts";
import { planningIn } from "../runs/plan.ts";
import { workspaceIssues } from "./workflow-checks.ts";
import { laidOut } from "./workflow-layout.ts";

const idSchema = z.string().min(1).max(64);

export const listWorkflowsInput = z.object({});

export function readWorkflowInputFor(locale: Locale) {
  return z.object({
    id: idSchema.describe(translate(locale, "runs:tools.workflowOrDraftId")),
  });
}

/**
 * Compact schema sent to the model (D-282): avoids shipping the full 13 kB
 * workflow graph schema on every turn while validating strictly with zod inside
 * `draftWorkflowTool`.
 */
export function draftWorkflowInputFor(locale: Locale) {
  return z.object({
    workflowId: idSchema
      .optional()
      .describe(translate(locale, "runs:tools.workflowId")),
    name: z.string().min(1).max(80),
    description: z.string().max(400).optional(),
    graph: z
      .union([z.string().min(2), z.record(z.string(), z.unknown())])
      .describe(translate(locale, "runs:tools.workflowGraph")),
  });
}

export function proposeWorkflowInputFor(locale: Locale) {
  return z.object({
    proposalId: idSchema.describe(translate(locale, "runs:tools.draftId")),
  });
}

type Where = {
  db: Database;
  workspaceId: string;
  agentMemberId: string;
  threadId?: string | undefined;
};
type Answer = { text: string; failed: boolean };

const json = (value: unknown): Answer => ({
  text: JSON.stringify(value, null, 1),
  failed: false,
});

function allowed(where: Where, action: "workflow.read" | "workflow.draft") {
  const verdict = authorize({
    actorMemberId: where.agentMemberId,
    targetMemberId: where.agentMemberId,
    action,
    planning: planningIn(where.db, where.threadId),
  });
  return verdict === "allow";
}

function refusal(locale: Locale): Answer {
  return { text: translate(locale, "runs:model.refusedByRule"), failed: true };
}

/** The workflows, the agent's pending drafts, and what a graph may name. */
export function listWorkflowsTool(where: Where): Answer {
  const { db, workspaceId } = where;
  if (!allowed(where, "workflow.read")) {
    return refusal(workspaceLocale(db, workspaceId));
  }
  const inWorkspace = eq(workflow.workspaceId, workspaceId);
  return json({
    workflows: db
      .select({
        id: workflow.id,
        name: workflow.name,
        description: workflow.description,
        active: workflow.active,
      })
      .from(workflow)
      .where(inWorkspace)
      .all(),
    drafts: db
      .select({
        id: workflowProposal.id,
        name: workflowProposal.name,
        workflowId: workflowProposal.workflowId,
      })
      .from(workflowProposal)
      .where(
        and(
          eq(workflowProposal.agentMemberId, where.agentMemberId),
          eq(workflowProposal.status, "pending"),
        ),
      )
      .all(),
    sensors: db
      .select({ id: sensor.id, name: sensor.name })
      .from(sensor)
      .where(eq(sensor.workspaceId, workspaceId))
      .all(),
    // Only those it may see: a hidden room's name is not its business.
    rooms: db
      .select()
      .from(channel)
      .where(and(eq(channel.workspaceId, workspaceId), isRoom()))
      .all()
      .filter((room) => inChannel(db, room, where.agentMemberId))
      .map(({ id, name }) => ({ id, name })),
  });
}

/** A workflow, or a draft with whether a human decided on it. */
export function readWorkflowTool(where: Where, input: unknown): Answer {
  const { db, workspaceId } = where;
  const locale = workspaceLocale(db, workspaceId);
  if (!allowed(where, "workflow.read")) return refusal(locale);
  const parsed = readWorkflowInputFor(locale).safeParse(input);
  const id = parsed.success ? parsed.data.id : "";
  const found = db
    .select()
    .from(workflow)
    .where(and(eq(workflow.id, id), eq(workflow.workspaceId, workspaceId)))
    .get();
  if (found) {
    const { id: _, workspaceId: __, ...rest } = found;
    return json({ id, kind: "workflow", ...rest });
  }
  const draft = db
    .select()
    .from(workflowProposal)
    .where(
      and(
        eq(workflowProposal.id, id),
        eq(workflowProposal.workspaceId, workspaceId),
      ),
    )
    .get();
  if (!draft) {
    return {
      text: translate(locale, "runs:model.workflow.notFound", { id }),
      failed: true,
    };
  }
  const { name, description, status, workflowId, graph } = draft;
  return json({
    id,
    kind: "draft",
    name,
    description,
    status,
    workflowId,
    graph,
  });
}

const invalid = (locale: Locale, issues: string): Answer => ({
  text: translate(locale, "runs:model.workflow.invalid", { issues }),
  failed: true,
});

const draftRequestSchema = workflowDraftSchema.extend({
  workflowId: idSchema.optional(),
});

function parseDraftInput(input: unknown): unknown {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return input;
  }
  const record = input as Record<string, unknown>;
  if (typeof record.graph !== "string") return record;
  try {
    return { ...record, graph: JSON.parse(record.graph) };
  } catch {
    return record;
  }
}

/**
 * Checks a whole graph against its rules and the workspace, places its nodes
 * and saves it as a draft. Nothing runs until a human accepts it.
 */
export function draftWorkflowTool(where: Where, input: unknown): Answer {
  const { db, workspaceId } = where;
  const locale = workspaceLocale(db, workspaceId);
  if (!allowed(where, "workflow.draft")) return refusal(locale);
  const parsed = draftRequestSchema.safeParse(parseDraftInput(input));
  if (!parsed.success) return invalid(locale, z.prettifyError(parsed.error));
  const { workflowId, name, description, graph } = parsed.data;
  const replaced =
    workflowId === undefined ||
    db
      .select({ id: workflow.id })
      .from(workflow)
      .where(
        and(eq(workflow.id, workflowId), eq(workflow.workspaceId, workspaceId)),
      )
      .get();
  if (!replaced) {
    return invalid(
      locale,
      translate(locale, "runs:model.workflow.notFound", { id: workflowId }),
    );
  }
  const issues = workspaceIssues(db, workspaceId, graph, locale);
  if (issues.length > 0) return invalid(locale, issues.join("\n"));
  const id = newId();
  db.insert(workflowProposal)
    .values({
      id,
      workspaceId,
      workflowId: workflowId ?? null,
      agentMemberId: where.agentMemberId,
      name,
      description,
      graph: laidOut(graph),
      createdAt: new Date(),
    })
    .run();
  const nodes = graph.nodes.length;
  return {
    text: translate(locale, "runs:model.workflow.drafted", { id, nodes }),
    failed: false,
  };
}
