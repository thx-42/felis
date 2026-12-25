import type { McpServer, McpServerConfig } from "@felis/shared";
import { mcpServerSchema } from "@felis/shared";
import { and, asc, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { mcpServer } from "../db/mcp-schema.ts";
import { AppError } from "../errors.ts";
import { secretNameSchema } from "../vault/refs.ts";
import type { createVault } from "../vault/vault.ts";
import { type ImportedSecret, sealSecrets, secretPrefix } from "./import.ts";

type Vault = ReturnType<typeof createVault>;
type McpServerRow = typeof mcpServer.$inferSelect;

export type NewMcpServer = {
  name: string;
  title: string;
  config: McpServerConfig;
  /** Secrets already sealed away by `parseMcpImport`; otherwise found here. */
  secrets?: ImportedSecret[];
};

const VAULT_REF = /\{\{vault:([^}]*)\}\}/g;

function toMcpServer(row: McpServerRow): McpServer {
  return mcpServerSchema.parse({
    id: row.id,
    name: row.name,
    title: row.title,
    config: row.config,
  });
}

function configValues(config: McpServerConfig): string[] {
  if (config.kind === "local") {
    return [...Object.values(config.env), ...config.args];
  }
  const values = Object.values(config.headers);
  if (config.oauth?.clientSecret) values.push(config.oauth.clientSecret);
  return values;
}

function vaultRefNames(config: McpServerConfig): string[] {
  const names: string[] = [];
  for (const value of configValues(config)) {
    for (const match of value.matchAll(VAULT_REF)) {
      const name = match[1];
      if (name && secretNameSchema.safeParse(name).success) names.push(name);
    }
  }
  return names;
}

export function findServer(
  db: Database,
  workspaceId: string,
  name: string,
): McpServer {
  const found = listServers(db, workspaceId).find(
    (server) => server.name === name,
  );
  if (!found) throw new AppError("NOT_FOUND", "api:errors.notFound");
  return found;
}

export function listServers(db: Database, workspaceId: string): McpServer[] {
  return db
    .select()
    .from(mcpServer)
    .where(eq(mcpServer.workspaceId, workspaceId))
    .orderBy(asc(mcpServer.name))
    .all()
    .map(toMcpServer);
}

function prepare(server: NewMcpServer, taken: Set<string>): NewMcpServer {
  if (taken.has(server.name)) {
    throw new AppError("MCP_SERVER_EXISTS", "mcp:errors.serverExists", {
      params: { name: server.name },
    });
  }
  taken.add(server.name);
  const sealed = sealSecrets(server.name, server.config);
  return {
    name: server.name,
    title: server.title,
    config: sealed.config,
    secrets: [...sealed.secrets, ...(server.secrets ?? [])],
  };
}

function insertServer(
  db: Database,
  vault: Vault,
  workspaceId: string,
  server: NewMcpServer,
  placed: string[],
): McpServer {
  for (const secret of server.secrets ?? []) {
    vault.set(workspaceId, secret.name, secret.value);
    placed.push(secret.name);
  }
  const row: McpServerRow = {
    id: newId(),
    workspaceId,
    name: server.name,
    title: server.title,
    config: server.config,
    tools: null,
    error: null,
    checkedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  db.insert(mcpServer).values(row).run();
  return toMcpServer(row);
}

/** Adds servers and their secrets in one transaction; a failure leaves nothing behind. */
export function addServers(
  db: Database,
  vault: Vault,
  workspaceId: string,
  servers: NewMcpServer[],
): McpServer[] {
  return db.transaction((tx) => {
    const taken = new Set(
      tx
        .select({ name: mcpServer.name })
        .from(mcpServer)
        .where(eq(mcpServer.workspaceId, workspaceId))
        .all()
        .map((row) => row.name),
    );
    const prepared = servers.map((server) => prepare(server, taken));
    const placed: string[] = [];
    try {
      return prepared.map((server) =>
        insertServer(tx, vault, workspaceId, server, placed),
      );
    } catch (error) {
      for (const name of placed) vault.remove(workspaceId, name);
      throw error;
    }
  });
}

/** Each server with the tools last read from it. */
export function serverTools(db: Database, workspaceId: string) {
  return db
    .select({
      name: mcpServer.name,
      title: mcpServer.title,
      tools: mcpServer.tools,
    })
    .from(mcpServer)
    .where(eq(mcpServer.workspaceId, workspaceId))
    .all()
    .map((row) => ({ ...row, tools: row.tools ?? [] }));
}

export function removeServer(
  db: Database,
  vault: Vault,
  workspaceId: string,
  name: string,
): void {
  const row = db
    .select()
    .from(mcpServer)
    .where(
      and(eq(mcpServer.workspaceId, workspaceId), eq(mcpServer.name, name)),
    )
    .get();
  if (!row) throw new AppError("NOT_FOUND", "api:errors.notFound");
  db.delete(mcpServer).where(eq(mcpServer.id, row.id)).run();
  // Only the secrets sealed for this server: a config may also cite another
  // secret of the vault (a provider's key), which must survive.
  const own = vaultRefNames(row.config).filter((secret) =>
    secret.startsWith(secretPrefix(row.name)),
  );
  for (const secret of own) vault.remove(workspaceId, secret);
}
