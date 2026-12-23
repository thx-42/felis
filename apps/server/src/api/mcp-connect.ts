import {
  mcpAccessSchema,
  mcpConnectSchema,
  mcpServerStatusSchema,
  mcpTestResultSchema,
  setMcpAccessSchema,
  startConnectSchema,
  testMcpSchema,
} from "@felis/shared";
import { type Context, Hono } from "hono";
import { loadAgentToChange } from "../agents/create-agent.ts";
import { ownerOfAgent } from "../agents/personal-guard.ts";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import { readTools } from "../mcp/activate.ts";
import type { McpAccess } from "../mcp/agent-access.ts";
import { afterSignIn, type CardDeps, mcpCardAt } from "../mcp/card-flow.ts";
import { agentAccess, setGrants, workspaceAgents } from "../mcp/grants.ts";
import { serverStatus, serverStatuses } from "../mcp/status.ts";
import { findServer, listServers } from "../mcp/store.ts";
import { requireSettings } from "../roles/role-guard.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

type Deps = CardDeps & { mcp: McpAccess };

function param(context: Context<SessionEnv>, name: string): string {
  const value = context.req.param(name);
  if (!value) throw new AppError("NOT_FOUND", "api:errors.notFound");
  return value;
}

function workspaceOf(db: Database, context: Context<SessionEnv>): string {
  const workspaceId = param(context, "ws");
  requireSettings(db, context, workspaceId);
  return workspaceId;
}

/** Checks a server now: a local one in the computer of an agent that has it. */
async function check(deps: Deps, context: Context<SessionEnv>) {
  const workspaceId = workspaceOf(deps.db, context);
  const server = findServer(deps.db, workspaceId, param(context, "name"));
  if (server.config.kind === "remote") {
    await deps.mcp.checkRemote(workspaceId, server);
  } else {
    const agents = await agentAccess(deps.db, workspaceId);
    const holder = agents.find(
      (agent) =>
        agent.computer &&
        agent.mcp.some((grant) => grant.server === server.name),
    );
    if (!holder) {
      throw new AppError("MCP_NO_HOLDER", "mcp:errors.noHolder", {
        params: { name: server.title },
      });
    }
    await deps.mcp.checkLocal(workspaceId, server, holder.memberId);
  }
  const status = serverStatus(deps.db, deps.vault, workspaceId, server.name);
  return context.json(mcpServerStatusSchema.parse(status));
}

async function connect(
  deps: Deps,
  context: Context<SessionEnv>,
  messageId: string | undefined,
) {
  const workspaceId = workspaceOf(deps.db, context);
  const serverName = param(context, "name");
  const userId = context.var.userId;
  const card = messageId ? mcpCardAt(deps.db, userId, messageId) : undefined;
  if (card && card.workspaceId !== workspaceId) {
    throw new AppError("NOT_FOUND", "api:errors.notFound");
  }
  const { url } = await deps.mcp.oauth.start({
    workspaceId,
    serverName,
    userId,
    messageId,
  });
  if (url === null) {
    const server = findServer(deps.db, workspaceId, serverName);
    await deps.mcp.checkRemote(workspaceId, server);
    if (messageId) {
      await afterSignIn(deps, { userId, messageId, failed: false });
    }
  }
  return context.json(mcpConnectSchema.parse({ url }));
}

function back(
  context: Context<SessionEnv>,
  result: "connected" | "failed" | "expired",
  from?: { workspaceId: string; serverName: string },
) {
  const search = new URLSearchParams({ section: "mcp", result });
  if (from) search.set("server", from.serverName);
  // Once expired, whose request it was is gone: the front picks a workspace.
  const page = from ? `/w/${from.workspaceId}/settings` : "/settings";
  return context.redirect(`${page}?${search}`);
}

/** Back to the chat card the sign-in started from, or to the settings. */
async function leave(
  deps: Deps,
  context: Context<SessionEnv>,
  pending: {
    workspaceId: string;
    serverName: string;
    messageId?: string | undefined;
  },
  result: "connected" | "failed",
) {
  const { messageId } = pending;
  if (!messageId) return back(context, result, pending);
  const failed = result === "failed";
  const userId = context.var.userId;
  const at = await afterSignIn(deps, { userId, messageId, failed });
  return context.redirect(`/w/${at.workspaceId}/t/${at.threadId}`);
}

/** Where the authorization page sends the human back. */
async function callback(deps: Deps, context: Context<SessionEnv>) {
  const state = context.req.query("state") ?? "";
  let pending: ReturnType<McpAccess["oauth"]["take"]>;
  try {
    pending = deps.mcp.oauth.take(state, context.var.userId);
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    return back(context, "expired");
  }
  const code = context.req.query("code");
  if (!code) return leave(deps, context, pending, "failed");
  try {
    requireMember(deps.db, context.var.userId, pending.workspaceId);
    const server = await deps.mcp.oauth.finish(pending, {
      code,
      issuer: context.req.query("iss"),
    });
    await deps.mcp.checkRemote(pending.workspaceId, server);
  } catch (error) {
    // Already logged by the OAuth step; the page tells the human.
    if (!(error instanceof AppError)) throw error;
    return leave(deps, context, pending, "failed");
  }
  return leave(deps, context, pending, "connected");
}

async function listAccess(deps: Deps, context: Context<SessionEnv>) {
  const workspaceId = workspaceOf(deps.db, context);
  // Someone else's personal agent is not shown, nor given anything here.
  const agents = (await agentAccess(deps.db, workspaceId)).filter((row) => {
    const owner = ownerOfAgent(deps.db, row.agentId);
    return owner === null || owner === context.var.userId;
  });
  return context.json(mcpAccessSchema.parse({ agents }));
}

/** Reads the tools of a server just given, when they are not known yet. */
async function readNew(deps: Deps, workspaceId: string, names: string[]) {
  const unread = new Set(
    serverStatuses(deps.db, deps.vault, workspaceId)
      .filter((server) => server.state === "unchecked")
      .map((server) => server.name),
  );
  const servers = listServers(deps.db, workspaceId).filter(
    (server) => names.includes(server.name) && unread.has(server.name),
  );
  await Promise.all(
    servers.map((server) => readTools(deps, workspaceId, server)),
  );
}

/** Connecting, checking and testing servers, and who may use them. */
export function mcpConnectRoutes(cards: CardDeps) {
  const routes = new Hono<SessionEnv>();
  const { db, mcp } = cards;
  if (!mcp) return routes;
  const deps = { ...cards, mcp };
  return routes
    .get("/mcp/oauth/callback", (context) => callback(deps, context))
    .post(
      "/workspaces/:ws/mcp-servers/:name/connect",
      jsonBody(startConnectSchema),
      (context) => connect(deps, context, context.req.valid("json").messageId),
    )
    .post("/workspaces/:ws/mcp-servers/:name/check", (context) =>
      check(deps, context),
    )
    .post(
      "/workspaces/:ws/mcp-test",
      jsonBody(testMcpSchema),
      async (context) => {
        const workspaceId = workspaceOf(db, context);
        const tools = await mcp.test(workspaceId, context.req.valid("json"));
        return context.json(mcpTestResultSchema.parse({ tools: tools.length }));
      },
    )
    .get("/workspaces/:ws/mcp-access", (context) => listAccess(deps, context))
    .put(
      "/workspaces/:ws/mcp-access/:member",
      jsonBody(setMcpAccessSchema),
      async (context) => {
        const workspaceId = workspaceOf(db, context);
        const memberId = param(context, "member");
        const { mcp: grants } = context.req.valid("json");
        const found = workspaceAgents(db, workspaceId).find(
          (row) => row.memberId === memberId,
        );
        // What it may use is its power zone: the same right as its other
        // settings.
        loadAgentToChange(db, context.var.userId, found?.agentId ?? "");
        await setGrants(db, { workspaceId, memberId, mcp: grants });
        await readNew(
          deps,
          workspaceId,
          grants.map((grant) => grant.server),
        );
        return listAccess(deps, context);
      },
    );
}
