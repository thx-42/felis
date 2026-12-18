import {
  type AgentHeader,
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
import {
  diagnoseToolName,
  diagnoseToolSpecs,
} from "../health/diagnose-tool.ts";
import { perLocale, translate } from "../i18n/i18n.ts";
import {
  libraryToolNames,
  libraryToolSpecs,
} from "../library/library-tools.ts";
import { isMacTool, macToolSpecs } from "../mac/mac-tools.ts";
import { proposeMcpInputs } from "../mcp/proposal.ts";
import { memoryToolNames, memoryToolSpecs } from "../memory/memory-tools.ts";
import { eventToolSpecs } from "../proactive/event-tools.ts";
import { moveOutputInputFor } from "../proactive/move-output-tool.ts";
import { wakeupInputFor } from "../proactive/wakeup-tool.ts";
import {
  draftWorkflowInputFor,
  listWorkflowsInput,
  proposeWorkflowInputFor,
  readWorkflowInputFor,
} from "../proactive/workflow-tools.ts";
import { proposeProjectSpecs } from "../projects/project-proposal.ts";
import { roleToolName, roleToolSpecs } from "../roles/role-tools.ts";
import { secretToolName, secretToolSpecs } from "../secrets/secret-tools.ts";
import { selfToolNames, selfToolSpecs } from "../skills/skill-tools.ts";
import { webToolNames, webToolSpecs } from "../web/web-tools.ts";
import {
  askUserInput,
  buildAskInput,
  buildAskUserInput,
  buildProposeAgentInput,
  buildProposeInput,
  buildProposeWorkspaceInput,
  buildShowHtmlInput,
  buildShowPlaceInput,
} from "./card-inputs.ts";
import { allComputerSpecs } from "./computer-specs.ts";
import { isComputerTool } from "./computer-tools.ts";
import { delegateSpecs } from "./delegate/spec.ts";
import { buildProposeGatewayInput } from "./gateway-card-input.ts";
import { withoutGatewayTools } from "./gateway-tools.ts";
import { handoverSpecs, handoverToolName } from "./handover.ts";
import type { McpRunTool } from "./mcp-catalog.ts";
import { findToolsName, mcpSpecs } from "./mcp-specs.ts";
import { projectToolSpecs } from "./project-inputs.ts";
import { showUiInputs } from "./show-ui.ts";

/** Ours are validated with zod; a server's tools keep its own JSON Schema. */
export type ToolSpec = { description: string; inputSchema: z.ZodType | Schema };

export { cardFromCall, isCardTool } from "./card-build.ts";
export { computerSpecs } from "./computer-specs.ts";
export { askUserInput };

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
    propose_gateway: {
      description: translate(locale, "runs:tools.proposeGateway"),
      inputSchema: buildProposeGatewayInput(locale),
    },
    show_ui: {
      description: translate(locale, "runs:tools.showUi"),
      inputSchema: showUiInputs[locale],
    },
    show_html: {
      description: translate(locale, "runs:tools.showHtml"),
      inputSchema: buildShowHtmlInput(locale),
    },
    show_place: {
      description: translate(locale, "runs:tools.showPlace"),
      inputSchema: buildShowPlaceInput(locale),
    },
    propose_workspace: {
      description: translate(locale, "runs:tools.proposeWorkspace"),
      inputSchema: buildProposeWorkspaceInput(locale),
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
  /** The thread is a Gateway chat: no cards, handover, Mac or vault tools. */
  gateway?: boolean | undefined;
  /** A personal agent working for an owner who may repair felis (D-288). */
  diagnose?: boolean | undefined;
  /** A personal agent's private talk with its human: no library there. */
  privateDm?: boolean | undefined;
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
  gateway,
  diagnose,
  privateDm,
}: ToolsOf): Record<string, ToolSpec> {
  if (toolsOff) return {};
  const withComputer = header.computer === true && computersOnline;
  const gatewayRun = gateway === true;
  const all: Record<string, ToolSpec> = {
    ...withoutGatewayTools(toolsByLocale[locale], gatewayRun),
    ...(header.nascent ? birthAskByLocale[locale] : {}),
    ...(withComputer ? allComputerSpecs(locale) : {}),
    ...(withComputer ? delegateSpecs(header, locale) : {}),
    ...(withComputer && !gatewayRun ? handoverSpecs(locale) : {}),
    ...(header.computer === true && mac && !gatewayRun
      ? macToolSpecs(locale)
      : {}),
    ...(projects ? projectToolSpecs(locale) : {}),
    ...(spawner && !gatewayRun ? proposeProjectSpecs(locale) : {}),
    ...mcpSpecs(mcp, locale),
    ...(manages?.agents ? chiefSpecs(locale) : {}),
    ...(manages?.roles ? roleToolSpecs(locale) : {}),
    ...memoryToolSpecs(locale),
    ...webToolSpecs(locale),
    ...(gatewayRun ? {} : secretToolSpecs(locale)),
    ...(diagnose ? diagnoseToolSpecs(locale) : {}),
    ...(privateDm ? {} : libraryToolSpecs(locale)),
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
    diagnoseToolName,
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
