import { randomUUID } from "node:crypto";
import { createSdkMcpServer, tool } from "@anthropic-ai/claude-agent-sdk";
import { type CliResult, type CliTurn, runCliTool } from "./bridge.ts";
import { shapeOf } from "./cli-specs.ts";
import type { ExecuteDeps } from "./execute.ts";
import { type ToolSpec, toolsFor } from "./tools.ts";
import { toolsOfRun } from "./tools-of-run.ts";

/** The MCP server name: Claude sees our tools as `mcp__felis__<name>`. */
export const claudeServerName = "felis";

export function claudeTurnTools(deps: ExecuteDeps, turn: CliTurn) {
  return toolsFor(toolsOfRun(deps, turn.job, turn));
}

type Run = (call: {
  callId: string;
  toolName: string;
  input: unknown;
}) => Promise<CliResult>;

/** Some of our tools, served in process to the Claude CLI (D-040). */
export function claudeServer(specs: Record<string, ToolSpec>, run: Run) {
  const tools = Object.entries(specs).map(([name, spec]) =>
    tool(name, spec.description, shapeOf(spec), async (args) => {
      const result = await run({
        callId: randomUUID(),
        toolName: name,
        input: args,
      });
      const images = (result.images ?? []).map((image) => ({
        type: "image" as const,
        ...image,
      }));
      return {
        content: [{ type: "text" as const, text: result.text }, ...images],
      };
    }),
  );
  return createSdkMcpServer({
    name: claudeServerName,
    version: "1.0.0",
    tools,
  });
}

export function claudeToolServer(deps: ExecuteDeps, turn: CliTurn) {
  return claudeServer(claudeTurnTools(deps, turn), (call) =>
    runCliTool(deps, turn, call),
  );
}
