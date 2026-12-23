import { createRequire } from "node:module";
import type { McpLocalConfig, McpRemoteConfig, McpServer } from "@felis/shared";
import {
  Client,
  type ClientOptions,
  SSEClientTransport,
  StreamableHTTPClientTransport,
  type Transport,
  UnauthorizedError,
} from "@modelcontextprotocol/client";
import type { Logger } from "pino";
import { z } from "zod";
import { AppError } from "../errors.ts";
import { substituteVaultRefs } from "../vault/substitute.ts";
import type { McpPoolDeps, McpSeat, McpTarget } from "./pool-types.ts";
import type { ProcessTransport } from "./process-transport.ts";

/** A local server such as an `npx -y` one may take a while to start. */
const LOCAL_CONNECT_TIMEOUT_MS = 120_000;

const packageJsonSchema = z.object({ version: z.string().optional() });

export type OpenedConnection = {
  client: Client;
  transport: Transport;
};

/** Opens the client and transport a pool connection talks through. */
export async function openConnection(input: {
  target: McpTarget;
  deps: McpPoolDeps;
  place: McpSeat | undefined;
}): Promise<OpenedConnection> {
  const { target, deps, place } = input;
  const config = target.server.config;
  if (config.kind === "remote") return openRemote(target, deps, config);
  if (place === undefined) {
    throw new Error("A local MCP server needs a seat in a computer.");
  }
  return openLocal(target, deps, config, place);
}

function readVersion(): string {
  const file: unknown = createRequire(import.meta.url)("../../package.json");
  return packageJsonSchema.parse(file).version ?? "0.0.0";
}

const version = readVersion();

/**
 * `negotiate` asks a remote server for the 2026-07-28 protocol, falling back
 * to the older one. A confirmation comes back to the caller: a human answers.
 */
function createClient(negotiate: boolean): Client {
  const options: ClientOptions = {
    capabilities: { elicitation: { form: {} } },
    inputRequired: { autoFulfill: false },
    ...(negotiate && { versionNegotiation: { mode: "auto" } }),
  };
  const client = new Client({ name: "felis", version }, options);
  // An older server asks while the call is open: nobody can answer there.
  client.setRequestHandler("elicitation/create", () => ({
    action: "decline",
  }));
  return client;
}

/** A value with its secrets, each kept to scrub it from logs. */
function revealed(
  workspaceId: string,
  value: string,
  deps: McpPoolDeps,
  secrets: Set<string>,
): string {
  return substituteVaultRefs(value, (ref) => {
    const secret = deps.resolve(workspaceId, ref);
    secrets.add(secret);
    return secret;
  });
}

function resolvedValues(
  workspaceId: string,
  values: Record<string, string>,
  deps: McpPoolDeps,
  secrets: Set<string>,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => [
      key,
      revealed(workspaceId, value, deps, secrets),
    ]),
  );
}

const httpError = z.object({
  code: z.unknown().optional(),
  status: z.unknown().optional(),
  data: z.object({ status: z.unknown().optional() }).optional(),
});

function isUnauthorized(error: unknown): boolean {
  if (error instanceof UnauthorizedError) return true;
  const parsed = httpError.safeParse(error);
  if (!parsed.success) return false;
  const { code, status, data } = parsed.data;
  return [code, status, data?.status].includes(401);
}

function unauthorized(name: string): AppError {
  return new AppError("MCP_UNAUTHORIZED", "mcp:errors.unauthorized", {
    params: { name },
  });
}

function unreachable(name: string): AppError {
  return new AppError("MCP_UNREACHABLE", "mcp:errors.unreachable", {
    params: { name },
  });
}

async function closeFailed(
  client: Client,
  serverName: string,
  logger: Pick<Logger, "warn">,
): Promise<void> {
  try {
    await client.close();
  } catch {
    // The error may carry the URL or a header: say only what is safe.
    logger.warn(
      { server: serverName },
      "Closing a failed MCP connection failed",
    );
  }
}

async function openRemoteAttempt(
  serverName: string,
  logger: Pick<Logger, "warn">,
  make: () => Transport,
  negotiate: boolean,
): Promise<OpenedConnection> {
  const transport = make();
  const client = createClient(negotiate);
  try {
    await client.connect(transport);
    return { client, transport };
  } catch (error) {
    await closeFailed(client, serverName, logger);
    throw error;
  }
}

function withFelisUserAgent(
  headers: Record<string, string>,
): Record<string, string> {
  const has = Object.keys(headers).some(
    (name) => name.toLowerCase() === "user-agent",
  );
  return has ? headers : { ...headers, "user-agent": "felis" };
}

async function openRemote(
  target: McpTarget,
  deps: McpPoolDeps,
  config: McpRemoteConfig,
): Promise<OpenedConnection> {
  const name = target.server.name;
  const secrets = new Set<string>();
  const headers = withFelisUserAgent(
    resolvedValues(target.workspaceId, config.headers, deps, secrets),
  );
  const url = new URL(config.url);
  const authProvider = deps.authProvider?.(target.workspaceId, target.server);
  const options = {
    requestInit: { headers },
    ...(authProvider && { authProvider }),
  };
  try {
    return await openRemoteAttempt(
      name,
      deps.logger,
      () => new StreamableHTTPClientTransport(url, options),
      true,
    );
  } catch (error) {
    if (isUnauthorized(error)) throw unauthorized(name);
  }
  try {
    return await openRemoteAttempt(
      name,
      deps.logger,
      () => new SSEClientTransport(url, options),
      false,
    );
  } catch (error) {
    if (isUnauthorized(error)) throw unauthorized(name);
    throw unreachable(name);
  }
}

function sanitize(text: string, secrets: Set<string>): string {
  const values = [...secrets].filter((value) => value !== "");
  values.sort((left, right) => right.length - left.length);
  return values.reduce((safe, value) => safe.split(value).join("***"), text);
}

function logProcessFailure(
  transport: ProcessTransport,
  secrets: Set<string>,
  server: McpServer,
  logger: Pick<Logger, "warn">,
): void {
  const tail = sanitize(transport.errorTail, secrets).trim();
  if (!tail) return;
  logger.warn(
    { server: server.name, errorTail: tail },
    "MCP server process failed to start",
  );
}

/** Fails a connection attempt that takes longer than `timeoutMs`. */
async function connectWithin(
  client: Client,
  transport: Transport,
  timeoutMs: number,
  logger: Pick<Logger, "warn">,
): Promise<void> {
  const connecting = client.connect(transport);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      void transport.close().catch(() => {
        logger.warn("Closing a timed-out MCP transport failed");
      });
      reject(new Error("The MCP connection timed out."));
    }, timeoutMs);
    timer.unref();
  });
  try {
    await Promise.race([connecting, timedOut]);
  } finally {
    clearTimeout(timer);
  }
}

async function openLocal(
  target: McpTarget,
  deps: McpPoolDeps,
  config: McpLocalConfig,
  place: McpSeat,
): Promise<OpenedConnection> {
  const secrets = new Set<string>();
  const env = resolvedValues(target.workspaceId, config.env, deps, secrets);
  const args = config.args.map((arg) =>
    revealed(target.workspaceId, arg, deps, secrets),
  );
  const transport = deps.openProcess({
    computerId: place.computerId,
    seat: place.seat,
    command: [config.command, ...args],
    env,
  });
  const client = createClient(false);
  try {
    await connectWithin(
      client,
      transport,
      LOCAL_CONNECT_TIMEOUT_MS,
      deps.logger,
    );
    return { client, transport };
  } catch {
    await closeFailed(client, target.server.name, deps.logger);
    logProcessFailure(transport, secrets, target.server, deps.logger);
    throw unreachable(target.server.name);
  }
}
