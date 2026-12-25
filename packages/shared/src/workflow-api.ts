import { z } from "zod";
import { workflowGraphSchema } from "./workflow.ts";

const isoDate = z.string();

/** A workflow as a human saves it from the canvas. */
export const saveWorkflowSchema = z.strictObject({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(1000),
  graph: workflowGraphSchema,
  active: z.boolean(),
  /** The version the change was made from; a newer one refuses it. */
  baseUpdatedAt: isoDate.optional(),
});

export const workflowRunStatusSchema = z.enum([
  "running",
  "waiting",
  "done",
  "silent",
  "failed",
  "interrupted",
]);

export const workflowStepSchema = z.object({
  nodeId: z.string(),
  status: z.enum(["running", "done", "skipped", "failed"]),
  output: z.record(z.string(), z.string()).nullable(),
  error: z.string().nullable(),
  startedAt: isoDate,
  endedAt: isoDate.nullable(),
});

export const workflowRunSchema = z.object({
  id: z.string(),
  triggerNodeId: z.string(),
  status: workflowRunStatusSchema,
  error: z.string().nullable(),
  startedAt: isoDate,
  endedAt: isoDate.nullable(),
  steps: z.array(workflowStepSchema),
});

export const workflowSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  active: z.boolean(),
  updatedAt: isoDate,
  lastRun: workflowRunSchema.omit({ steps: true }).nullable(),
});

export const workflowDetailSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  active: z.boolean(),
  graph: workflowGraphSchema,
  updatedAt: isoDate,
});

export const workflowProposalSchema = z.object({
  id: z.string(),
  workflowId: z.string().nullable(),
  agentMemberId: z.string(),
  name: z.string(),
  description: z.string(),
  graph: workflowGraphSchema,
  status: z.enum(["pending", "accepted", "declined"]),
  createdAt: isoDate,
  decidedByMemberId: z.string().nullable(),
  decidedAt: isoDate.nullable(),
});

export const workflowsSchema = z.object({
  workflows: z.array(workflowSummarySchema),
});
export const workflowTrialStepSchema = z.object({
  nodeId: z.string(),
  /** `would`: not run, only its resolved inputs shown; `skipped`: branch not taken. */
  status: z.enum(["done", "would", "skipped", "failed"]),
  /** What a node that really ran left for the next ones. */
  output: z.record(z.string(), z.string()),
  branch: z.enum(["yes", "no"]).nullable(),
  /** Inputs with values filled; a vault reference stays a reference. */
  inputs: z.record(z.string(), z.string()),
  error: z.string().nullable(),
});

export const workflowTrialSchema = z.object({
  steps: z.array(workflowTrialStepSchema),
});

export const workflowRunsSchema = z.object({
  runs: z.array(workflowRunSchema),
});

export type SaveWorkflow = z.infer<typeof saveWorkflowSchema>;
export type WorkflowTrial = z.infer<typeof workflowTrialSchema>;
export type WorkflowTrialStep = z.infer<typeof workflowTrialStepSchema>;
export type WorkflowRunView = z.infer<typeof workflowRunSchema>;
export type WorkflowSummary = z.infer<typeof workflowSummarySchema>;
export type WorkflowDetail = z.infer<typeof workflowDetailSchema>;
export type WorkflowProposalView = z.infer<typeof workflowProposalSchema>;

/** Where one talks an automation over, once opened, and with whom (D-415). */
export const workflowConversationSchema = z.object({
  conversation: z
    .object({ threadId: z.string(), agentMemberId: z.string() })
    .nullable(),
});

export const openWorkflowConversationSchema = z.strictObject({
  agentId: z.string().min(1),
});
