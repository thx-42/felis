import type { AgentMcp } from "@felis/shared";
import { and, asc, eq, isNull } from "drizzle-orm";
import { readAgentFile, writeAgentFile } from "../agents/agent-store.ts";
import type { Database } from "../db/database.ts";
import { agent, member, workspace } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { assertUnlocked } from "../roles/role-guard.ts";
import type { createVault } from "../vault/vault.ts";
import { officialServers } from "./officials.ts";
import { addServers, listServers } from "./store.ts";

/** The browser server shipped in the computer image: ticked by default. */
export const browserServer = "browser";

type Vault = ReturnType<typeof createVault>;

export function workspaceAgents(db: Database, workspaceId: string) {
  return (
    db
      .select({ memberId: member.id, agentId: agent.id, path: agent.filePath })
      .from(member)
      .innerJoin(agent, eq(agent.id, member.agentId))
      // Visitors are given nothing here: their powers are their home's.
      .where(
        and(
          eq(member.workspaceId, workspaceId),
          eq(agent.workspaceId, workspaceId),
          isNull(agent.retiredAt),
        ),
      )
      .orderBy(asc(agent.id))
      .all()
  );
}

/** The agents of a workspace with what their files say of MCP. */
export async function agentAccess(db: Database, workspaceId: string) {
  return Promise.all(
    workspaceAgents(db, workspaceId).map(async (row) => {
      const { header } = await readAgentFile(row.path);
      return {
        memberId: row.memberId,
        agentId: row.agentId,
        handle: header.handle,
        name: header.name,
        appearance: header.appearance,
        computer: header.computer === true,
        access: header.access ?? ("full" as const),
        mcp: header.mcp ?? [],
      };
    }),
  );
}

async function writeGrants(path: string, mcp: AgentMcp[]) {
  const file = await readAgentFile(path);
  const { mcp: _previous, ...header } = file.header;
  await writeAgentFile(path, {
    ...file,
    header: { ...header, ...(mcp.length > 0 && { mcp }) },
  });
}

/** A human sets the servers of an agent: a change to its power zone. */
export async function setGrants(
  db: Database,
  input: { workspaceId: string; memberId: string; mcp: AgentMcp[] },
): Promise<void> {
  const found = workspaceAgents(db, input.workspaceId).find(
    (row) => row.memberId === input.memberId,
  );
  if (!found) throw new AppError("NOT_FOUND", "agents:errors.agentNotFound");
  assertUnlocked(db, input.workspaceId, input.memberId);
  const known = new Set(
    listServers(db, input.workspaceId).map((server) => server.name),
  );
  const unique = new Map(
    input.mcp
      .filter((grant) => known.has(grant.server))
      .map((grant) => [grant.server, grant]),
  );
  await writeGrants(found.path, [...unique.values()]);
}

const hasBrowser = (db: Database, workspaceId: string) =>
  listServers(db, workspaceId).some((server) => server.name === browserServer);

/** The browser is part of the computer: its server comes with it (D-105). */
function installBrowser(db: Database, vault: Vault, workspaceId: string) {
  if (hasBrowser(db, workspaceId)) return;
  addServers(db, vault, workspaceId, officialServers(browserServer, {}));
}

/** Gives an agent that just got a computer its browser, ticked. */
export async function grantBrowser(
  db: Database,
  vault: Vault,
  workspaceId: string,
  path: string,
): Promise<void> {
  installBrowser(db, vault, workspaceId);
  await tickBrowser(path);
}

async function tickBrowser(path: string): Promise<void> {
  const { header } = await readAgentFile(path);
  const granted = header.mcp ?? [];
  if (granted.some((grant) => grant.server === browserServer)) return;
  await writeGrants(path, [...granted, { server: browserServer }]);
}

/** The browser was just added: every agent with a computer gets it. */
export async function grantBrowserToAll(
  db: Database,
  workspaceId: string,
): Promise<void> {
  for (const row of workspaceAgents(db, workspaceId)) {
    const { header } = await readAgentFile(row.path);
    if (header.computer === true) await tickBrowser(row.path);
  }
}

/**
 * Computers given before the browser came with them: their workspace gets it
 * at start. A workspace that has it keeps its agents' ticks as they are.
 */
export async function ensureBrowsers(
  db: Database,
  vault: Vault,
): Promise<void> {
  for (const { id } of db.select({ id: workspace.id }).from(workspace).all()) {
    if (hasBrowser(db, id)) continue;
    const agents = await agentAccess(db, id);
    if (!agents.some((entry) => entry.computer)) continue;
    installBrowser(db, vault, id);
    await grantBrowserToAll(db, id);
  }
}
