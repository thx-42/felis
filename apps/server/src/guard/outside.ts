import { delegateToolName, isMcpToolName } from "@felis/shared";
import { isMacTool } from "../mac/mac-tools.ts";
import { isComputerTool } from "../runs/computer-inputs.ts";
import { isProjectTool } from "../runs/project-inputs.ts";

/**
 * Calls whose result brings text the agent did not write and no human of the
 * workspace said: a page, a command's output, a server's answer, another
 * agent's reply, a note anyone may have written. The guard reads them to see
 * where a request for a login may come from (D-096).
 */
export function readsOutside(name: string): boolean {
  return (
    isComputerTool(name) ||
    isProjectTool(name) ||
    isMacTool(name) ||
    isMcpToolName(name) ||
    name === delegateToolName ||
    [
      "ask_my_spaces",
      "message_agent",
      "propose_goal",
      "read_goal",
      "read_note",
      "search_library",
      "read_artifact",
      "list_artifacts",
      "list_recent_sessions",
      "read_thread",
      "read_workflow",
      "list_workflows",
      "use_skill",
      "web_search",
      "web_fetch",
      "list_skills",
    ].includes(name)
  );
}
