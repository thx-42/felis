import { handoverToolName } from "./handover.ts";
import type { ToolSpec } from "./tools.ts";

const gatewayOmitted = new Set<string>([
  "ask_choices",
  "propose_profile",
  "propose_agent",
  "propose_mcp_server",
  "propose_gateway",
  "show_ui",
  "show_html",
  "propose_workflow",
  "propose_project",
  handoverToolName,
]);

/** The tools a Gateway thread does not get: cards, handover, Mac and vault. */
export function withoutGatewayTools(
  specs: Record<string, ToolSpec>,
  gateway: boolean,
): Record<string, ToolSpec> {
  if (!gateway) return specs;
  return Object.fromEntries(
    Object.entries(specs).filter(([name]) => !gatewayOmitted.has(name)),
  );
}
