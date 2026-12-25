import {
  type CreateMcpServer,
  createMcpServerSchema,
  type ImportMcpServers,
  importMcpServersSchema,
  mcpServerListSchema,
  mcpServerSchema,
  mcpServersSchema,
  previewMcpImportSchema,
  registrySearchSchema,
} from "@felis/shared";
import { type Context, Hono } from "hono";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import { activate } from "../mcp/activate.ts";
import type { McpAccess } from "../mcp/agent-access.ts";
import type { CardDeps } from "../mcp/card-flow.ts";
import { dropGrants } from "../mcp/grants.ts";
import { parseMcpImport } from "../mcp/import.ts";
import {
  countRegistry,
  registrySyncedAt,
  searchRegistry,
} from "../mcp/registry.ts";
import { serverStatuses } from "../mcp/status.ts";
import { addServers, listServers, removeServer } from "../mcp/store.ts";
import { requireSettings } from "../roles/role-guard.ts";
import type { createVault } from "../vault/vault.ts";
import { mcpCatalogRoutes } from "./mcp-catalog.ts";
import { mcpConnectRoutes } from "./mcp-connect.ts";
import type { SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

type Vault = ReturnType<typeof createVault>;
type McpContext = Context<SessionEnv>;

function requiredParam(context: McpContext, name: string): string {
  const value = context.req.param(name);
  if (!value) throw new AppError("NOT_FOUND", "api:errors.notFound");
  return value;
}

function memberWorkspace(db: Database, context: McpContext): string {
  const workspaceId = requiredParam(context, "ws");
  requireSettings(db, context, workspaceId);
  return workspaceId;
}

function list(db: Database, vault: Vault, context: McpContext) {
  const workspaceId = memberWorkspace(db, context);
  const servers = serverStatuses(db, vault, workspaceId);
  return context.json(mcpServerListSchema.parse({ servers }));
}

async function create(
  deps: CardDeps,
  context: McpContext,
  input: CreateMcpServer,
) {
  const { db, vault } = deps;
  const workspaceId = memberWorkspace(db, context);
  const { agents, ...server } = input;
  const servers = addServers(db, vault, workspaceId, [server]);
  if (agents) {
    await activate(deps, {
      userId: context.var.userId,
      workspaceId,
      servers,
      agents,
    });
  }
  return context.json(mcpServerSchema.parse(servers[0]), 201);
}

async function importServers(
  deps: CardDeps,
  context: McpContext,
  input: ImportMcpServers,
) {
  const { db, vault } = deps;
  const workspaceId = memberWorkspace(db, context);
  const taken = new Set(listServers(db, workspaceId).map((s) => s.name));
  const wanted = input.names && new Set(input.names);
  const servers = addServers(
    db,
    vault,
    workspaceId,
    parseMcpImport(input.text, taken).filter(
      (server) => !wanted || wanted.has(server.name),
    ),
  );
  const { agents } = input;
  if (agents) {
    await activate(deps, {
      userId: context.var.userId,
      workspaceId,
      servers,
      agents,
    });
  }
  return context.json(mcpServersSchema.parse({ servers }), 201);
}

const registryQuerySchema = z.string().max(200).optional();

function searchCatalog(db: Database, context: McpContext) {
  memberWorkspace(db, context);
  const parsed = registryQuerySchema.safeParse(context.req.query("q"));
  if (!parsed.success) {
    throw new AppError("INVALID_REQUEST", "api:errors.invalidForm");
  }
  const query = parsed.data ?? "";
  return context.json(
    registrySearchSchema.parse({
      entries: searchRegistry(db, query),
      syncedAt: registrySyncedAt(db),
      total: countRegistry(db, query),
    }),
  );
}

/** What a pasted block holds, before anything is saved. */
function preview(db: Database, context: McpContext, text: string) {
  const workspaceId = memberWorkspace(db, context);
  const taken = new Set(listServers(db, workspaceId).map((s) => s.name));
  const found = parseMcpImport(text, taken);
  return context.json(
    previewMcpImportSchema.parse({
      servers: found.map(({ name, title, config }) => ({
        name,
        title,
        kind: config.kind,
      })),
      secrets: found.reduce((sum, s) => sum + (s.secrets?.length ?? 0), 0),
    }),
  );
}

async function remove(
  db: Database,
  vault: Vault,
  mcp: McpAccess | undefined,
  context: McpContext,
) {
  const workspaceId = memberWorkspace(db, context);
  const name = requiredParam(context, "name");
  removeServer(db, vault, workspaceId, name);
  await dropGrants(db, workspaceId, name);
  await mcp?.removed(workspaceId, name);
  return context.body(null, 204);
}

export function mcpRoutes(deps: CardDeps) {
  const { db, vault, mcp } = deps;
  return new Hono<SessionEnv>()
    .get("/workspaces/:ws/mcp-servers", (context) => list(db, vault, context))
    .post(
      "/workspaces/:ws/mcp-servers",
      jsonBody(createMcpServerSchema),
      (context) => create(deps, context, context.req.valid("json")),
    )
    .post(
      "/workspaces/:ws/mcp-servers/import",
      jsonBody(importMcpServersSchema),
      (context) => importServers(deps, context, context.req.valid("json")),
    )
    .post(
      "/workspaces/:ws/mcp-servers/import/preview",
      jsonBody(importMcpServersSchema),
      (context) => preview(db, context, context.req.valid("json").text),
    )
    .delete("/workspaces/:ws/mcp-servers/:name", (context) =>
      remove(db, vault, mcp, context),
    )
    .get("/workspaces/:ws/mcp-registry", (context) =>
      searchCatalog(db, context),
    )
    .route("/", mcpConnectRoutes(deps))
    .route("/", mcpCatalogRoutes(deps));
}
