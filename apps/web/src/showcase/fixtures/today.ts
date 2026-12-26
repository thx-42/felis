import type { Panel, PanelNeed, ToolCall } from "@felis/shared";
import { showcaseCopy } from "../copy.ts";
import { on } from "../fake-api.ts";
import { agents, members } from "./identity.ts";

const copy = showcaseCopy();

/** Today's items are dated against the clock: the page keeps only what happened since midnight. */
const midnight = new Date().setHours(0, 0, 0, 1);
const ago = (minutes: number) =>
  new Date(Math.max(midnight, Date.now() - minutes * 60_000)).toISOString();

const face = (handle: string) => {
  const agent = agents.find((a) => a.handle === handle);
  if (agent === undefined) throw new Error(`unknown agent ${handle}`);
  return {
    memberId: `m-${handle}`,
    name: agent.name,
    appearance: agent.appearance,
  };
};
const where = (handle: string, runId: string) => ({
  runId,
  threadId: "t-general",
  workspaceId: "ws-home",
  agent: face(handle),
  mine: true,
});

const call: ToolCall = {
  id: "tc-role",
  runId: "run-olive",
  toolName: "send_email",
  summary: copy.today.callSummary,
  status: "pending",
  output: null,
  exitCode: null,
  role: {
    mode: "first",
    askerMemberId: "m-camille",
    deciders: ["m-camille"],
    voted: [],
    yes: 0,
  },
  startedAt: ago(8),
  endedAt: null,
};

const needs: PanelNeed[] = [
  {
    ...where("luna", "run-luna-dentist"),
    kind: "question",
    at: ago(12),
    question: copy.today.question,
    card: {
      kind: "choices",
      question: copy.today.question,
      options: [copy.today.choices.thursday, copy.today.choices.tuesday],
      multiple: false,
    },
  },
  { ...where("olive", "run-olive"), kind: "approval", at: ago(8), call },
];

const panel: Panel = { needs, working: [], done: [], next: null };

const entry = (
  id: string,
  handle: string,
  minutes: number,
  title: string,
  excerpt: string,
  actions?: Array<"write_note" | "bash">,
) => {
  const author = members.find((m) => m.handle === handle);
  if (author === undefined) throw new Error(`unknown member ${handle}`);
  return {
    id,
    threadId: "t-general",
    workspaceId: "ws-home",
    title,
    author,
    excerpt,
    ...(actions ? { actions } : {}),
    runId: `run-${id}`,
    direct: false,
    at: ago(minutes),
  };
};

const activity = [
  entry(
    "caramel-1",
    "caramel",
    95,
    copy.today.activity.mail.title,
    copy.today.activity.mail.excerpt,
  ),
  entry(
    "pixel-1",
    "pixel",
    80,
    copy.today.activity.backups.title,
    copy.today.activity.backups.excerpt,
  ),
  entry(
    "tofu-1",
    "tofu",
    60,
    copy.today.activity.invoices.title,
    copy.today.activity.invoices.excerpt,
  ),
];

on(/^\/api\/representative$/, () => ({
  agentId: null,
  rhythm: "morning",
  alerts: true,
  answersAgents: true,
  accepts: false,
  computers: false,
  places: [],
}));
on(/^\/api\/representative\/report$/, () => ({
  agentId: null,
  homeWorkspaceId: null,
  spaces: [],
}));
on(/^\/api\/panel$/, () => panel);
on(/^\/api\/panel\/activity$/, () => activity);
on(/^\/api\/workspaces\/[^/]+\/follow-ups$/, () => []);
on(/^\/api\/workspaces\/[^/]+\/people-cards\/questions$/, () => []);
