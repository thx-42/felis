import {
  type AgentHeader,
  foundToolCaller,
  isMcpToolName,
  type McpServer,
  type McpTool,
  mcpServerSchema,
} from "@felis/shared";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { homeOf } from "../agents/seat.ts";
import type { Database } from "../db/database.ts";
import { mcpServer } from "../db/mcp-schema.ts";
import { authorize, type Verdict } from "../permissions/authorize.ts";

/** A tool of a server given to an agent, under the name the model sees. */
export type McpRunTool = { name: string; server: McpServer; tool: McpTool };

/** `mcp__felis__` in front of it must still fit in 64 characters. */
const nameLength = 50;

function modelName(server: string, tool: string, taken: Set<string>): string {
  const base = `${server}__${tool.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
  let name = base.slice(0, nameLength);
  for (let next = 2; taken.has(name); next += 1) {
    name = `${base.slice(0, nameLength - 4)}_${next}`;
  }
  taken.add(name);
  return name;
}

/**
 * Every tool of the agent's reachable servers, as last read from them,
 * whatever its permission.
 */
export function grantedTools(
  db: Database,
  workspaceId: string,
  header: AgentHeader,
): McpRunTool[] {
  const granted = new Set(header.mcp?.map((grant) => grant.server));
  if (granted.size === 0) return [];
  const rows = db
    .select()
    .from(mcpServer)
    .where(eq(mcpServer.workspaceId, workspaceId))
    .orderBy(asc(mcpServer.name))
    .all()
    .filter((row) => granted.has(row.name) && row.error === null);
  const taken = new Set<string>();
  return rows.flatMap((row) => {
    const server = mcpServerSchema.parse(row);
    return (row.tools ?? []).map((tool) => ({
      name: modelName(server.name, tool.name, taken),
      server,
      tool,
    }));
  });
}

/** authorize()'s verdict on one call of a server's tool. */
export function mcpCallVerdict(
  found: McpRunTool,
  input: { agentMemberId: string; header: AgentHeader; planning: boolean },
): Verdict {
  return authorize({
    actorMemberId: input.agentMemberId,
    targetMemberId: input.agentMemberId,
    action: "mcp.call",
    powers: input.header,
    planning: input.planning,
    mcp: {
      server: found.server.name,
      tool: found.tool.name,
      readOnly: found.tool.readOnly,
    },
  });
}

/** The tools worth showing the model: all but those turned off. */
export function offeredTools(
  db: Database,
  agent: { agentMemberId: string; header: AgentHeader },
): McpRunTool[] {
  const home = homeOf(db, agent.agentMemberId);
  return grantedTools(db, home, agent.header).filter(
    (found) => mcpCallVerdict(found, { ...agent, planning: false }) !== "deny",
  );
}

export const foundCallInput = z.object({
  name: z.string().min(1).max(200),
  arguments: z.record(z.string(), z.unknown()).optional(),
});

export type ResolvedCall = {
  found: McpRunTool;
  args: Record<string, unknown>;
};

const argsSchema = z.record(z.string(), z.unknown());

/**
 * The server tool a call means, called directly or through `call_found_tool`;
 * undefined when the agent has no such tool.
 */
export function resolveMcpCall(
  db: Database,
  agent: { agentMemberId: string; header: AgentHeader },
  call: { toolName: string; input: unknown },
): ResolvedCall | undefined {
  if (!isMcpToolName(call.toolName)) return undefined;
  const indirect = call.toolName === foundToolCaller;
  const wrapped = indirect ? foundCallInput.safeParse(call.input) : undefined;
  if (wrapped && !wrapped.success) return undefined;
  const name = wrapped?.data.name ?? call.toolName;
  const args = argsSchema.safeParse(
    wrapped ? (wrapped.data.arguments ?? {}) : (call.input ?? {}),
  );
  const home = homeOf(db, agent.agentMemberId);
  const found = grantedTools(db, home, agent.header).find(
    (candidate) => candidate.name === name,
  );
  return found && args.success ? { found, args: args.data } : undefined;
}
