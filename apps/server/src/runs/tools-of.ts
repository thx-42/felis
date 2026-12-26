import type { AgentHeader, Locale } from "@felis/shared";
import type { McpRunTool } from "./mcp-catalog.ts";

/** What a set of tools is chosen from. */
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
  /** The space lets agents write whole pages; yes by default. */
  freePages?: boolean | undefined;
  goal?: boolean | undefined; // the run is a turn of a goal (D-232)
  inReview?: boolean | undefined; // hidden heartbeat / idle-review thread
  manages?: { agents: boolean; roles: boolean } | undefined; // its roles (D-244)
  /** The thread is a Gateway chat: no cards, handover, Mac or vault tools. */
  gateway?: boolean | undefined;
  /** A personal agent's private talk with its human: no library there. */
  privateDm?: boolean | undefined;
  /** A personal agent working for an owner who may repair felis (D-357). */
  diagnose?: boolean | undefined;
  /** Its owner's private talk with the agent that represents them (D-427). */
  represents?: boolean | undefined;
};
