// Routes of the workflows pages, registered with on() from ../fake-api.ts.
import type {
  WorkflowDetail,
  WorkflowRunView,
  WorkflowSummary,
} from "@felis/shared";
import { showcaseCopy } from "../copy.ts";
import { on } from "../fake-api.ts";

const copy = showcaseCopy();
const updatedAt = "2026-03-12T18:00:00.000Z";

const detail: WorkflowDetail = {
  id: "wf-cantine",
  name: copy.workflows.name,
  description: copy.workflows.description,
  active: false,
  updatedAt,
  graph: {
    nodes: [
      {
        id: "horaire",
        type: "schedule",
        label: copy.workflows.nodes.schedule,
        position: { x: 0, y: 120 },
        config: { cron: "0 8 * * 1" },
      },
      {
        id: "lecture",
        type: "quarantine",
        label: copy.workflows.nodes.quarantine,
        position: { x: 340, y: 120 },
        config: { agent: "caramel", fields: ["montant", "echeance"] },
      },
      {
        id: "juge",
        type: "agent",
        label: copy.workflows.nodes.judge,
        position: { x: 680, y: 120 },
        config: {
          agent: "caramel",
          input: "{{ lecture.summary }}",
          instructions: copy.workflows.instructions,
          maySkip: true,
          withTools: false,
        },
      },
      {
        id: "message",
        type: "message",
        label: copy.workflows.nodes.message,
        position: { x: 1020, y: 120 },
        config: {
          agent: "caramel",
          destination: { kind: "dm", human: "camille" },
          text: "{{ juge.reply }}",
        },
      },
    ],
    edges: [
      { from: "horaire", to: "lecture" },
      { from: "lecture", to: "juge" },
      { from: "juge", to: "message" },
    ],
    comments: [],
    groups: [],
    drawings: [],
  },
};

const step = (nodeId: string, minute: number, text: string) => ({
  nodeId,
  status: "done" as const,
  output: { text },
  error: null,
  startedAt: `2026-03-09T07:00:${String(minute).padStart(2, "0")}.000Z`,
  endedAt: `2026-03-09T07:00:${String(minute + 4).padStart(2, "0")}.000Z`,
});

const run: WorkflowRunView = {
  id: "run-1",
  triggerNodeId: "horaire",
  status: "done",
  error: null,
  startedAt: "2026-03-09T07:00:00.000Z",
  endedAt: "2026-03-09T07:00:20.000Z",
  steps: [
    step("horaire", 0, copy.workflows.steps.schedule),
    step("lecture", 2, copy.workflows.steps.quarantine),
    step("juge", 8, copy.workflows.steps.judge),
    step("message", 14, copy.workflows.steps.message),
  ],
};

const summary: WorkflowSummary = {
  id: detail.id,
  name: detail.name,
  description: detail.description,
  active: detail.active,
  updatedAt,
  lastRun: {
    id: run.id,
    triggerNodeId: run.triggerNodeId,
    status: run.status,
    error: null,
    startedAt: run.startedAt,
    endedAt: run.endedAt,
  },
};

on(/^\/api\/workspaces\/[^/]+\/workflows$/, () => ({ workflows: [summary] }));
on(/^\/api\/workspaces\/[^/]+\/workflows\/[^/]+$/, () => detail);
on(/^\/api\/workspaces\/[^/]+\/workflows\/[^/]+\/runs$/, () => ({
  runs: [run],
}));
on(/^\/api\/workspaces\/[^/]+\/workflow-proposals$/, () => ({ proposals: [] }));
on(/^\/api\/workspaces\/[^/]+\/sensors$/, () => ({ sensors: [] }));
on(/^\/api\/workspaces\/[^/]+\/workflows\/[^/]+\/conversation$/, () => ({
  conversation: null,
}));
