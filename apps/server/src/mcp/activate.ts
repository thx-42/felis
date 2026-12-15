import type { McpServer } from "@felis/shared";
import type { Database } from "../db/database.ts";
import { assertMayChangeAgent } from "../roles/role-guard.ts";
import type { McpAccess } from "./agent-access.ts";
import { agentAccess, setGrants } from "./grants.ts";

type Deps = { db: Database; mcp?: McpAccess | undefined };

/**
 * Gives servers to agents; a local one only to those with a computer, where
 * it runs.
 */
async function give(
  db: Database,
  input: {
    userId: string;
    workspaceId: string;
    servers: McpServer[];
    agents: string[];
  },
): Promise<void> {
  const { userId, workspaceId, servers, agents } = input;
  const wanted = new Set(agents);
  for (const agent of await agentAccess(db, workspaceId)) {
    if (!wanted.has(agent.memberId)) continue;
    const held = new Set(agent.mcp.map((grant) => grant.server));
    const added = servers
      .filter((server) => !held.has(server.name))
      .filter((server) => server.config.kind === "remote" || agent.computer)
      .map((server) => ({ server: server.name }));
    if (added.length === 0) continue;
    assertMayChangeAgent(db, userId, agent.agentId);
    await setGrants(db, {
      workspaceId,
      memberId: agent.memberId,
      mcp: [...agent.mcp, ...added],
    });
  }
}

/**
 * Reads a server's tools now. A server that waits for a sign-in is read when
 * the human comes back; a local one needs an agent with a computer.
 */
export async function readTools(
  { db, mcp }: Deps,
  workspaceId: string,
  server: McpServer,
): Promise<void> {
  if (!mcp) return;
  if (server.config.kind === "remote") {
    if (!server.config.oauth) await mcp.checkRemote(workspaceId, server);
    return;
  }
  const holder = (await agentAccess(db, workspaceId)).find(
    (agent) =>
      agent.computer && agent.mcp.some((grant) => grant.server === server.name),
  );
  if (holder) await mcp.checkLocal(workspaceId, server, holder.memberId);
}

/** What follows adding servers: they are lent, and their tools read. */
export async function activate(
  deps: Deps,
  input: {
    userId: string;
    workspaceId: string;
    servers: McpServer[];
    agents: string[];
  },
): Promise<void> {
  const { workspaceId, servers } = input;
  await give(deps.db, input);
  await Promise.all(
    servers.map((server) => readTools(deps, workspaceId, server)),
  );
}
