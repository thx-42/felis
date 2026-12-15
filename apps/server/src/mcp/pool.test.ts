import { fileURLToPath } from "node:url";
import type { McpServer } from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { AppError } from "../errors.ts";
import { createMcpPool } from "./pool.ts";
import type { McpPoolDeps, McpTarget } from "./pool-types.ts";
import { startMcpHttpServer } from "./testing/http-server.ts";
import {
  type LocalProcess,
  startLocalProcess,
  stopLocalProcesses,
} from "./testing/local-process.ts";

const echoServer = fileURLToPath(
  new URL("./testing/echo-server.ts", import.meta.url),
);
const silent = { warn: () => undefined };

afterEach(stopLocalProcesses);

function server(name: string, config: McpServer["config"]): McpServer {
  return { id: `id-${name}`, name, title: name, config };
}

function localTarget(name: string, number = 1, inUse = () => false): McpTarget {
  return {
    workspaceId: "workspace",
    server: server(name, {
      kind: "local",
      command: process.execPath,
      args: [echoServer],
      env: {},
    }),
    computer: {
      seat: async () => ({
        computerId: "computer-1",
        seat: { number, name: "milo", inherits: false },
        inUse,
      }),
    },
  };
}

function remoteTarget(name: string, url: string): McpTarget {
  return {
    workspaceId: "workspace",
    server: server(name, {
      kind: "remote",
      url,
      headers: { Authorization: "{{vault:k}}" },
    }),
  };
}

function localDeps(processes: LocalProcess[], idleMs?: number): McpPoolDeps {
  return {
    resolve: () => {
      throw new Error("A local target has no vault reference.");
    },
    openProcess: (input) => {
      const process = startLocalProcess(input.command);
      processes.push(process);
      return process.transport;
    },
    ...(idleMs === undefined ? {} : { idleMs }),
    logger: silent,
  };
}

function remoteDeps(resolve: McpPoolDeps["resolve"]): McpPoolDeps {
  return {
    resolve,
    openProcess: () => {
      throw new Error("A remote target must not open a process.");
    },
    logger: silent,
  };
}

async function failure(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    return error;
  }
  throw new Error("Expected the call to fail.");
}

test("lists and calls tools through one local process", async () => {
  const processes: LocalProcess[] = [];
  const pool = createMcpPool(localDeps(processes));
  const target = localTarget("echo");

  const tools = await pool.listTools(target);
  expect(tools).toEqual([
    {
      name: "echo",
      description: "Returns the text it was given.",
      readOnly: true,
      inputSchema: expect.objectContaining({ type: "object" }),
    },
  ]);

  const result = await pool.callTool(target, "echo", { text: "bonjour" });
  expect(result).toEqual({ isError: false, text: "bonjour", images: [] });
  expect(processes).toHaveLength(1);

  await pool.close();
  await expect(processes[0]?.exited).resolves.toBe(0);
});

test("opens one process for two simultaneous calls", async () => {
  const processes: LocalProcess[] = [];
  const pool = createMcpPool(localDeps(processes));
  const target = localTarget("echo-two");

  const [tools, result] = await Promise.all([
    pool.listTools(target),
    pool.callTool(target, "echo", { text: "bonjour" }),
  ]);

  expect(tools[0]?.name).toBe("echo");
  expect(result.text).toBe("bonjour");
  expect(processes).toHaveLength(1);
  await pool.close();
});

test("closes an idle process and opens a new one on the next call", async () => {
  const processes: LocalProcess[] = [];
  const pool = createMcpPool(localDeps(processes, 50));
  const target = localTarget("echo-idle");

  await pool.listTools(target);
  expect(processes).toHaveLength(1);
  await expect(processes[0]?.exited).resolves.toBe(0);

  const result = await pool.callTool(target, "echo", { text: "encore" });
  expect(result.text).toBe("encore");
  expect(processes).toHaveLength(2);
  await pool.close();
});

test("gives each agent of a computer its own process", async () => {
  const processes: LocalProcess[] = [];
  const pool = createMcpPool(localDeps(processes));
  await pool.listTools(localTarget("browser", 1));
  await pool.listTools(localTarget("browser", 2));
  await pool.listTools(localTarget("browser", 1));
  expect(processes).toHaveLength(2);
  await pool.close();
});

test("keeps a process open while its agent works or is watched", async () => {
  const processes: LocalProcess[] = [];
  const pool = createMcpPool(localDeps(processes, 20));
  let inUse = true;
  const target = localTarget("browser", 1, () => inUse);
  await pool.listTools(target);
  await new Promise((done) => setTimeout(done, 100));
  await pool.listTools(target);
  expect(processes).toHaveLength(1);
  inUse = false;
  await new Promise((done) => setTimeout(done, 100));
  await pool.listTools(target);
  expect(processes).toHaveLength(2);
  await pool.close();
});

test("lists and calls tools on a remote server with a vault header", async () => {
  const server = await startMcpHttpServer();
  const pool = createMcpPool(
    remoteDeps((workspaceId, ref) => {
      expect(workspaceId).toBe("workspace");
      expect(ref).toBe("{{vault:k}}");
      return "Bearer secret-1";
    }),
  );
  try {
    const target = remoteTarget("remote", server.url);
    const tools = await pool.listTools(target);
    expect(tools).toEqual([
      {
        name: "echo",
        description: "Returns the text it was given.",
        readOnly: true,
        inputSchema: expect.objectContaining({ type: "object" }),
      },
    ]);

    const result = await pool.callTool(target, "echo", { text: "bonjour" });
    expect(result).toEqual({ isError: false, text: "bonjour", images: [] });
    expect(server.requests[0]?.["user-agent"]).toBe("felis");
  } finally {
    await pool.close();
    await server.close();
  }
});

test("announces itself as felis unless a header says otherwise", async () => {
  const server = await startMcpHttpServer();
  const pool = createMcpPool(remoteDeps(() => "Bearer secret-1"));
  try {
    const custom: McpTarget = {
      ...remoteTarget("custom", server.url),
      server: {
        ...remoteTarget("custom", server.url).server,
        config: {
          kind: "remote",
          url: server.url,
          headers: {
            Authorization: "{{vault:k}}",
            "User-Agent": "my-client",
          },
        },
      },
    };
    await pool.listTools(custom);
    expect(server.requests[0]?.["user-agent"]).toBe("my-client");
  } finally {
    await pool.close();
    await server.close();
  }
});

test("reports MCP_UNAUTHORIZED without leaking the header value", async () => {
  const server = await startMcpHttpServer();
  const pool = createMcpPool(remoteDeps(() => "Bearer wrong-secret"));
  try {
    const target = remoteTarget("secure", server.url);
    const error = await failure(pool.listTools(target));

    expect(error.code).toBe("MCP_UNAUTHORIZED");
    expect(error.message).not.toContain("wrong-secret");
    expect(error.message).not.toContain("Bearer");
  } finally {
    await pool.close();
    await server.close();
  }
});

test("reports MCP_UNREACHABLE when the URL answers nothing", async () => {
  const server = await startMcpHttpServer();
  const url = server.url;
  await server.close();
  const pool = createMcpPool(remoteDeps(() => "Bearer secret-1"));
  try {
    const error = await failure(pool.listTools(remoteTarget("down", url)));
    expect(error.code).toBe("MCP_UNREACHABLE");
  } finally {
    await pool.close();
  }
});
