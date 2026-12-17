import {
  type AgentAppearance,
  type AgentHeader,
  type Card,
  defaultLocale,
  delegateToolName,
  isMcpToolName,
  type Locale,
  projectToolNames,
} from "@felis/shared";
import type { Schema } from "ai";
import type { z } from "zod";
import { chiefSpecs, chiefToolNames } from "../agents/chief-tools.ts";
import { messageAgentInputFor } from "../agents/message-agent.ts";
import { artifactToolSpecs } from "../artifacts/artifact-specs.ts";
import { artifactToolNames } from "../artifacts/artifact-tools.ts";
import { boardToolNames, boardToolSpecs } from "../board/board-tools.ts";
import { roomToolSpecs } from "../chat/room-tool-specs.ts";
import { roomToolNames } from "../chat/room-tools.ts";
import {
  goalTeamToolNames,
  goalToolNames,
  goalToolSpecs,
} from "../goals/goal-tool-input.ts";
import { perLocale, translate } from "../i18n/i18n.ts";
import {
  libraryToolNames,
  libraryToolSpecs,
} from "../library/library-tools.ts";
import { isMacTool, macToolSpecs } from "../mac/mac-tools.ts";
import { proposedMcp, proposeMcpInputs } from "../mcp/proposal.ts";
import { memoryToolNames, memoryToolSpecs } from "../memory/memory-tools.ts";
import { type AgentAction, authorize } from "../permissions/authorize.ts";
import { eventToolSpecs } from "../proactive/event-tools.ts";
import { moveOutputInputFor } from "../proactive/move-output-tool.ts";
import { wakeupInputFor } from "../proactive/wakeup-tool.ts";
import {
  draftWorkflowInputFor,
  listWorkflowsInput,
  proposeWorkflowInputFor,
  readWorkflowInputFor,
} from "../proactive/workflow-tools.ts";
import {
  proposedProject,
  proposeProjectSpecs,
} from "../projects/project-proposal.ts";
import { roleToolName, roleToolSpecs } from "../roles/role-tools.ts";
import { secretToolName, secretToolSpecs } from "../secrets/secret-tools.ts";
import { selfToolNames, selfToolSpecs } from "../skills/skill-tools.ts";
import { webToolNames, webToolSpecs } from "../web/web-tools.ts";
import { plainCard } from "./card-build.ts";
import {
  askUserInput,
  buildAskInput,
  buildAskUserInput,
  buildProposeAgentInput,
  buildProposeInput,
  buildShowHtmlInput,
} from "./card-inputs.ts";
import { allComputerSpecs } from "./computer-specs.ts";
import { isComputerTool } from "./computer-tools.ts";
import { delegateSpecs } from "./delegate/spec.ts";
import { handoverSpecs, handoverToolName } from "./handover.ts";
import type { McpRunTool } from "./mcp-catalog.ts";
import { findToolsName, mcpSpecs } from "./mcp-specs.ts";
import { projectToolSpecs } from "./project-inputs.ts";
import { shownUi, showUiInputs } from "./show-ui.ts";

/** Ours are validated with zod; a server's tools keep its own JSON Schema. */
export type ToolSpec = { description: string; inputSchema: z.ZodType | Schema };

export { computerSpecs } from "./computer-specs.ts";
export { askUserInput };

const names = [
  "ask_choices",
  "propose_profile",
  "propose_agent",
  "propose_mcp_server",
  "show_ui",
  "show_html",
  "propose_workflow",
  "propose_project",
] as const;
type ToolName = (typeof names)[number];

/** No `execute`: a call only becomes a card for the human to answer. */
function buildTools(locale: Locale) {
  return {
    ask_choices: {
      description: translate(locale, "runs:tools.askChoices"),
      inputSchema: buildAskInput(locale, false),
    },
    propose_profile: {
      description: translate(locale, "runs:tools.proposeProfile"),
      inputSchema: buildProposeInput(locale),
    },
    propose_agent: {
      description: translate(locale, "runs:tools.proposeAgent.tool"),
      inputSchema: buildProposeAgentInput(locale),
    },
    propose_mcp_server: {
      description: translate(locale, "runs:tools.proposeMcp"),
      inputSchema: proposeMcpInputs[locale],
    },
    show_ui: {
      description: translate(locale, "runs:tools.showUi"),
      inputSchema: showUiInputs[locale],
    },
    show_html: {
      description: translate(locale, "runs:tools.showHtml"),
      inputSchema: buildShowHtmlInput(locale),
    },
    propose_workflow: {
      description: translate(locale, "runs:tools.proposeWorkflow"),
      inputSchema: proposeWorkflowInputFor(locale),
    },
    list_workflows: {
      description: translate(locale, "runs:tools.listWorkflows"),
      inputSchema: listWorkflowsInput,
    },
    read_workflow: {
      description: translate(locale, "runs:tools.readWorkflow"),
      inputSchema: readWorkflowInputFor(locale),
    },
    draft_workflow: {
      description: translate(locale, "runs:tools.draftWorkflow"),
      inputSchema: draftWorkflowInputFor(locale),
    },
    schedule_wakeup: {
      description: translate(locale, "runs:tools.wakeup"),
      inputSchema: wakeupInputFor(locale),
    },
    ...eventToolSpecs(locale),
    move_workflow_output: {
      description: translate(locale, "runs:tools.moveOutput"),
      inputSchema: moveOutputInputFor(locale),
    },
    message_agent: {
      description: translate(locale, "runs:tools.messageAgent"),
      inputSchema: messageAgentInputFor(locale),
    },
    ask_user: {
      description: translate(locale, "runs:tools.askUser"),
      inputSchema: buildAskUserInput(locale),
    },
  } satisfies Record<string, { description: string; inputSchema: z.ZodType }>;
}

const toolsByLocale = perLocale(buildTools);
const birthAskByLocale = perLocale((locale: Locale) => ({
  ask_choices: {
    description: translate(locale, "runs:tools.askChoices"),
    inputSchema: buildAskInput(locale, true),
  },
}));

export type ToolsOf = {
  header: AgentHeader;
  computersOnline: boolean;
  locale: Locale;
  /** The tools of the agent's MCP servers that it may be offered. */
  mcp?: McpRunTool[] | undefined;
  /** A workflow node without its tools gets none at all (D-090). */
  toolsOff?: boolean | undefined;
  /** The agent has a right on at least one project of the workspace (D-141). */
  projects?: boolean | undefined;
  /** Projects can run here (a spawner): the agent may propose one. */
  spawner?: boolean | undefined;
  mac?: boolean | undefined; // a linked Mac can share its screen (D-198)
  goal?: boolean | undefined; // the run is a turn of a goal (D-232)
  manages?: { agents: boolean; roles: boolean } | undefined; // its roles (D-244)
};

/** The tools an agent gets: its computer's only when it has one. */
export function toolsFor({
  header,
  computersOnline,
  locale,
  mcp = [],
  toolsOff,
  projects,
  spawner,
  mac,
  goal,
  manages,
}: ToolsOf): Record<string, ToolSpec> {
  if (toolsOff) return {};
  const withComputer = header.computer === true && computersOnline;
  const all: Record<string, ToolSpec> = {
    ...toolsByLocale[locale],
    ...(header.nascent ? birthAskByLocale[locale] : {}),
    ...(withComputer ? allComputerSpecs(locale) : {}),
    ...(withComputer ? delegateSpecs(header, locale) : {}),
    ...(withComputer ? handoverSpecs(locale) : {}),
    ...(header.computer === true && mac ? macToolSpecs(locale) : {}),
    ...(projects ? projectToolSpecs(locale) : {}),
    ...(spawner ? proposeProjectSpecs(locale) : {}),
    ...mcpSpecs(mcp, locale),
    ...(manages?.agents ? chiefSpecs(locale) : {}),
    ...(manages?.roles ? roleToolSpecs(locale) : {}),
    ...memoryToolSpecs(locale),
    ...webToolSpecs(locale),
    ...secretToolSpecs(locale),
    ...libraryToolSpecs(locale),
    ...boardToolSpecs(locale),
    ...roomToolSpecs(locale),
    ...artifactToolSpecs(locale),
    ...goalToolSpecs(locale, goal === true),
    ...selfToolSpecs(locale),
  };
  // Deterministic order preserves provider prompt caches across MCP reconnects (D-282).
  return Object.fromEntries(
    Object.entries(all).sort(([left], [right]) => left.localeCompare(right)),
  );
}

/** Tools whose call only becomes a card under the message. */
export function isCardTool(name: string): boolean {
  return names.some((known) => known === name);
}

/** Tools whose call pauses or continues the run, instead of ending it. */
export function runsInLoop(name: string): boolean {
  const inLoop = [
    "ask_user",
    handoverToolName,
    ...selfToolNames,
    "list_workflows",
    "read_workflow",
    "draft_workflow",
    "message_agent",
    "move_workflow_output",
    "schedule_wakeup",
    "list_events",
    "create_event",
    "delete_event",
    ...chiefToolNames,
    roleToolName,
    ...memoryToolNames,
    ...webToolNames,
    secretToolName,
    ...libraryToolNames,
    ...boardToolNames,
    ...roomToolNames,
    ...artifactToolNames,
    ...goalToolNames,
    ...goalTeamToolNames,
    findToolsName,
    delegateToolName,
    ...projectToolNames,
  ];
  return (
    inLoop.includes(name) ||
    isComputerTool(name) ||
    isMacTool(name) ||
    isMcpToolName(name)
  );
}

const actions: Record<ToolName, AgentAction> = {
  ask_choices: "choices.ask",
  propose_profile: "profile.propose",
  propose_agent: "agent.propose",
  propose_mcp_server: "mcp.propose",
  show_ui: "ui.show",
  show_html: "ui.show",
  propose_workflow: "workflow.propose",
  propose_project: "project.propose",
};

/**
 * Turns a tool call into the card to show, once authorized. Returns undefined
 * when the call is unknown, refused or malformed.
 */
export function cardFromCall(
  call: { toolName: string; input: unknown },
  agent: { memberId: string; appearance: AgentAppearance },
): Card | undefined {
  const name = names.find((known) => known === call.toolName);
  if (!name) return undefined;
  const verdict = authorize({
    actorMemberId: agent.memberId,
    action: actions[name],
    targetMemberId: agent.memberId,
  });
  if (verdict !== "allow") return undefined;
  if (name === "show_ui") {
    const shown = shownUi(call.input);
    return "card" in shown ? shown.card : undefined;
  }
  const proposed =
    (name === "propose_mcp_server" && proposedMcp(call.input, defaultLocale)) ||
    (name === "propose_project" && proposedProject(call.input, defaultLocale));
  if (proposed) return "card" in proposed ? proposed.card : undefined;
  return plainCard(name, call.input, agent.appearance);
}
