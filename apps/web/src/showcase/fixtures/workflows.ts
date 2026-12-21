// Routes of the workflows pages, registered with on() from ../fake-api.ts.
import type {
  WorkflowDetail,
  WorkflowRunView,
  WorkflowSummary,
} from "@felis/shared";
import { on } from "../fake-api.ts";

const updatedAt = "2026-03-12T18:00:00.000Z";

const detail: WorkflowDetail = {
  id: "wf-cantine",
  name: "Mails de la cantine",
  description:
    "Chaque lundi, Caramel lit les mails de la cantine et vous écrit s'il y a quelque chose à payer.",
  active: false,
  updatedAt,
  graph: {
    nodes: [
      {
        id: "horaire",
        type: "schedule",
        label: "Chaque lundi, 8:00",
        position: { x: 0, y: 120 },
        config: { cron: "0 8 * * 1" },
      },
      {
        id: "lecture",
        type: "quarantine",
        label: "Lit les mails de la cantine",
        position: { x: 340, y: 120 },
        config: { agent: "caramel", fields: ["montant", "echeance"] },
      },
      {
        id: "juge",
        type: "agent",
        label: "Juge s'il y a quelque chose à payer",
        position: { x: 680, y: 120 },
        config: {
          agent: "caramel",
          input: "{{ lecture.summary }}",
          instructions:
            "Dis s'il y a une facture de cantine à payer cette semaine, et pour quand.",
          maySkip: true,
          withTools: false,
        },
      },
      {
        id: "message",
        type: "message",
        label: "Vous écrit, ou se tait",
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
    step("horaire", 0, "lundi 9 mars, 8:00"),
    step("lecture", 2, "Facture de février : 74,20 €, échéance mardi midi."),
    step("juge", 8, "Oui : 74,20 € à payer avant mardi midi."),
    step("message", 14, "Message envoyé à Camille."),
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
