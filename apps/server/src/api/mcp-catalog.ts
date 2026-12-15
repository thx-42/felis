import {
  type AddOfficial,
  addOfficialSchema,
  mcpServersSchema,
  officialsSchema,
} from "@felis/shared";
import { type Context, Hono } from "hono";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import { activate } from "../mcp/activate.ts";
import type { CardDeps } from "../mcp/card-flow.ts";
import { browserServer, grantBrowserToAll } from "../mcp/grants.ts";
import { officialServers, officials } from "../mcp/officials.ts";
import { registryDraft } from "../mcp/registry-draft.ts";
import { addServers, listServers } from "../mcp/store.ts";
import { requireSettings } from "../roles/role-guard.ts";
import type { SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

type CatalogContext = Context<SessionEnv>;

const draftNameSchema = z.string().min(1).max(300);

function requiredParam(context: CatalogContext, name: string): string {
  const value = context.req.param(name);
  if (!value) throw new AppError("NOT_FOUND", "api:errors.notFound");
  return value;
}

function memberWorkspace(db: Database, context: CatalogContext): string {
  const workspaceId = requiredParam(context, "ws");
  requireSettings(db, context, workspaceId);
  return workspaceId;
}

function listOfficials(db: Database, context: CatalogContext) {
  const workspaceId = memberWorkspace(db, context);
  const taken = new Set(listServers(db, workspaceId).map((s) => s.name));
  return context.json(
    officialsSchema.parse({
      officials: officials.map((official) => ({
        id: official.id,
        title: official.title,
        category: official.category,
        needs: official.needs,
        added: official.servers.every(({ name }) => taken.has(name)),
      })),
    }),
  );
}

async function addOfficial(
  deps: CardDeps,
  context: CatalogContext,
  input: AddOfficial,
) {
  const { db, vault } = deps;
  const workspaceId = memberWorkspace(db, context);
  const id = requiredParam(context, "id");
  const taken = new Set(listServers(db, workspaceId).map((s) => s.name));
  const fresh = officialServers(id, input).filter(
    (server) => !taken.has(server.name),
  );
  const servers = addServers(db, vault, workspaceId, fresh);
  // The browser comes ticked for the agents that have a computer.
  if (servers.some((server) => server.name === browserServer)) {
    await grantBrowserToAll(db, workspaceId);
  }
  if (input.agents) {
    await activate(deps, {
      userId: context.var.userId,
      workspaceId,
      servers,
      agents: input.agents,
    });
  }
  return context.json(mcpServersSchema.parse({ servers }), 201);
}

function draft(db: Database, context: CatalogContext) {
  memberWorkspace(db, context);
  const parsed = draftNameSchema.safeParse(context.req.query("name"));
  if (!parsed.success) {
    throw new AppError("INVALID_REQUEST", "api:errors.invalidForm");
  }
  return context.json(registryDraft(db, parsed.data));
}

export function mcpCatalogRoutes(deps: CardDeps) {
  const { db } = deps;
  return new Hono<SessionEnv>()
    .get("/workspaces/:ws/mcp-officials", (context) =>
      listOfficials(db, context),
    )
    .post(
      "/workspaces/:ws/mcp-officials/:id",
      jsonBody(addOfficialSchema),
      (context) => addOfficial(deps, context, context.req.valid("json")),
    )
    .get("/workspaces/:ws/mcp-registry-draft", (context) => draft(db, context));
}
