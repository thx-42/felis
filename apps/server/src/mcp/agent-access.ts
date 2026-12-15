import type {
  AgentHeader,
  McpRemoteConfig,
  McpServer,
  McpTool,
} from "@felis/shared";
import { and, eq } from "drizzle-orm";
import type { Logger } from "pino";
import type { Database } from "../db/database.ts";
import { mcpServer } from "../db/mcp-schema.ts";
import { AppError } from "../errors.ts";
import type { SecretRegistry } from "../secret-registry.ts";
import type { createVault } from "../vault/vault.ts";
import type { McpAnswer } from "./confirmation.ts";
import { createMcpOAuth } from "./oauth.ts";
import { createMcpPool } from "./pool.ts";
import type { McpPoolDeps, McpSeat, McpTarget } from "./pool-types.ts";
import type { McpCallResult } from "./results.ts";
import { listServers } from "./store.ts";

const localListTtlMs = 24 * 60 * 60 * 1000;
const imagesTtlMs = 5 * 60_000;
const imagesMax = 64;

export type McpAccessDeps = {
  db: Database;
  vault: ReturnType<typeof createVault>;
  registry: SecretRegistry;
  logger: Pick<Logger, "warn">;
  /** Absent without a spawner: local servers are then unavailable. */
  computers?:
    | {
        seatOf(agentMemberId: string): Promise<McpSeat>;
        openProcess: McpPoolDeps["openProcess"];
      }
    | undefined;
  /** The instance's address, where OAuth sends the human back. */
  origin: string;
  idleMs?: number;
};

export type McpAgent = {
  workspaceId: string;
  agentMemberId: string;
  header: AgentHeader;
};

export type McpUnreachable = { title: string; code: string };

type Context = McpAccessDeps & {
  pool: ReturnType<typeof createMcpPool>;
};

function targetOf(
  context: Context,
  agent: McpAgent,
  server: McpServer,
): McpTarget {
  const { workspaceId, agentMemberId } = agent;
  if (server.config.kind === "remote") return { workspaceId, server };
  const { computers } = context;
  if (!computers || agent.header.computer !== true) {
    throw new AppError("NO_COMPUTER", "runs:errors.noComputer");
  }
  return {
    workspaceId,
    server,
    computer: { seat: () => computers.seatOf(agentMemberId) },
  };
}

function record(
  db: Database,
  server: McpServer,
  outcome: { tools: McpTool[] } | { error: string },
): void {
  db.update(mcpServer)
    .set({
      ...("tools" in outcome
        ? { tools: outcome.tools, error: null }
        : { error: outcome.error }),
      checkedAt: new Date(),
    })
    .where(eq(mcpServer.id, server.id))
    .run();
}

function isFresh(db: Database, server: McpServer): boolean {
  const row = db
    .select({
      tools: mcpServer.tools,
      error: mcpServer.error,
      checkedAt: mcpServer.checkedAt,
    })
    .from(mcpServer)
    .where(and(eq(mcpServer.id, server.id)))
    .get();
  if (!row?.tools || row.error !== null || !row.checkedAt) return false;
  return Date.now() - row.checkedAt.getTime() < localListTtlMs;
}

/** Connects and remembers the server's tools; returns the failure, if any. */
async function check(
  context: Context,
  server: McpServer,
  target: () => McpTarget,
): Promise<McpUnreachable | undefined> {
  try {
    const tools = await context.pool.listTools(target());
    record(context.db, server, { tools });
    return undefined;
  } catch (error) {
    const code = error instanceof AppError ? error.code : "MCP_UNREACHABLE";
    context.logger.warn(
      { server: server.name, code },
      "An MCP server could not be reached",
    );
    record(context.db, server, { error: code });
    return { title: server.title, code };
  }
}

async function checkRemote(
  context: Context,
  workspaceId: string,
  server: McpServer,
) {
  // New tokens or settings: an open connection would still use the old ones.
  await context.pool.drop(workspaceId, server.name);
  return check(context, server, () => ({ workspaceId, server }));
}

async function checkLocal(
  context: Context,
  input: { workspaceId: string; server: McpServer; memberId: string },
) {
  const { workspaceId, server, memberId } = input;
  const { computers } = context;
  await context.pool.drop(workspaceId, server.name);
  return check(context, server, () => {
    if (!computers) throw new AppError("NO_COMPUTER", "runs:errors.noComputer");
    const seat = () => computers.seatOf(memberId);
    return { workspaceId, server, computer: { seat } };
  });
}

/** Connects to a server not yet saved, then forgets it. */
async function testRemote(
  context: Context,
  workspaceId: string,
  config: McpRemoteConfig,
) {
  // The space keeps it apart from any saved server's name.
  const name = "test connection";
  const server = { id: name, name, title: new URL(config.url).host, config };
  const { oauth: _oauth, ...plain } = config;
  try {
    return await context.pool.listTools({
      workspaceId,
      server: { ...server, config: plain },
    });
  } finally {
    await context.pool.drop(workspaceId, name);
  }
}

/**
 * Before a run: reads the tools of the agent's servers. A local server whose
 * list is known is not started, nor its computer, until a tool is called.
 */
async function refresh(
  context: Context,
  agent: McpAgent,
): Promise<McpUnreachable[]> {
  const granted = new Set(agent.header.mcp?.map((grant) => grant.server));
  if (granted.size === 0) return [];
  const wanted = listServers(context.db, agent.workspaceId).filter(
    (server) =>
      granted.has(server.name) &&
      !(server.config.kind === "local" && isFresh(context.db, server)),
  );
  const failures = await Promise.all(
    wanted.map((server) =>
      check(context, server, () => targetOf(context, agent, server)),
    ),
  );
  return failures.filter((failure) => failure !== undefined);
}

function maskedFailure(error: unknown, registry: SecretRegistry): Error {
  if (error instanceof AppError) {
    const params = Object.fromEntries(
      Object.entries(error.params).map(([key, value]) => [
        key,
        typeof value === "string" ? registry.mask(value) : value,
      ]),
    );
    return new AppError(error.code, error.key, { params });
  }
  const message = error instanceof Error ? error.message : String(error);
  return new Error(registry.mask(message));
}

async function call(
  context: Context,
  agent: McpAgent,
  input: {
    server: McpServer;
    tool: string;
    args: Record<string, unknown>;
    answer?: McpAnswer | undefined;
  },
): Promise<McpCallResult> {
  const target = targetOf(context, agent, input.server);
  let result: McpCallResult;
  try {
    result = await context.pool.callTool(target, input.tool, input.args, {
      answer: input.answer,
    });
  } catch (error) {
    throw maskedFailure(error, context.registry);
  }
  const { confirmation } = result;
  // A server must never give a secret of the vault back to a model.
  return {
    ...result,
    text: context.registry.mask(result.text),
    ...(confirmation && {
      confirmation: {
        ...confirmation,
        message: context.registry.mask(confirmation.message),
      },
    }),
  };
}

/** The MCP servers of a workspace, as agents use them. */
export function createMcpAccess(deps: McpAccessDeps) {
  const oauth = createMcpOAuth(deps);
  const pool = createMcpPool({
    authProvider: oauth.providerFor,
    resolve: (workspaceId, ref) => deps.vault.resolve(workspaceId, ref),
    openProcess: (input) => {
      if (!deps.computers) {
        throw new AppError("NO_COMPUTER", "runs:errors.noComputer");
      }
      return deps.computers.openProcess(input);
    },
    logger: deps.logger,
    ...(deps.idleMs !== undefined && { idleMs: deps.idleMs }),
  });
  const context: Context = { ...deps, pool };
  type KeptImages = { list: McpCallResult["images"]; at: number };
  const images = new Map<string, KeptImages>();
  const purgeImages = (now = Date.now()) => {
    for (const [id, kept] of images) {
      if (now - kept.at > imagesTtlMs) images.delete(id);
    }
  };
  return {
    oauth,
    checkRemote: (ws: string, server: McpServer) =>
      checkRemote(context, ws, server),
    checkLocal: (ws: string, server: McpServer, memberId: string) =>
      checkLocal(context, { workspaceId: ws, server, memberId }),
    test: (ws: string, config: McpRemoteConfig) =>
      testRemote(context, ws, config),
    refresh: (agent: McpAgent) => refresh(context, agent),
    call: (agent: McpAgent, input: Parameters<typeof call>[2]) =>
      call(context, agent, input),
    keepImages(callId: string, list: McpCallResult["images"]): void {
      if (list.length === 0) return;
      const now = Date.now();
      purgeImages(now);
      images.delete(callId);
      while (images.size >= imagesMax) {
        const oldest = images.keys().next().value;
        if (oldest === undefined) break;
        images.delete(oldest);
      }
      images.set(callId, { list, at: now });
    },
    takeImages(callId: string): McpCallResult["images"] {
      purgeImages();
      const kept = images.get(callId);
      images.delete(callId);
      return kept?.list ?? [];
    },
    discardImages(callIds: readonly string[]): void {
      for (const callId of callIds) images.delete(callId);
    },
    drop: (ws: string, name: string) => pool.drop(ws, name),
    async removed(ws: string, name: string): Promise<void> {
      oauth.forget(ws, name);
      await pool.drop(ws, name);
    },
    close: () => pool.close(),
  };
}

export type McpAccess = ReturnType<typeof createMcpAccess>;
