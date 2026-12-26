import { type ChildProcess, spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { type ServerType, serve } from "@hono/node-server";
import { Hono } from "hono";
import { pino } from "pino";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createSpawnerLink } from "../computers/link.ts";
import { createProcessRelay } from "../computers/process-relay.ts";
import { mountSpawner } from "../computers/spawner-route.ts";
import { computerProcess } from "./computer-process.ts";
import { createMcpPool } from "./pool.ts";
import type { McpTarget } from "./pool-types.ts";

/** The computer image to try: `docker build -t <name> docker/computer`. */
const image = process.env.FELIS_TEST_COMPUTER_IMAGE;
const computerId = `browser-${process.pid}`;
const spawner = fileURLToPath(
  new URL("../../../spawner/src/main.ts", import.meta.url),
);

const seat = { number: 1, name: "milo", inherits: false };

/** The official browser server, with a secret to see who can read it. */
const target: McpTarget = {
  workspaceId: "w1",
  computer: { seat: async () => ({ computerId, seat, inUse: () => true }) },
  server: {
    id: "s1",
    name: "browser",
    title: "Playwright",
    config: {
      kind: "local",
      command: "felis-browser-mcp",
      args: [],
      env: { FELIS_PROBE: "probe-secret-value" },
    },
  },
};

/** The real spawner process, linked to a real server, driving Docker. */
async function startPlant(
  dir: string,
  link: ReturnType<typeof createSpawnerLink>,
  processes: ReturnType<typeof createProcessRelay>,
): Promise<{ server: ServerType; child: ChildProcess }> {
  await writeFile(join(dir, "token"), "t0ken\n");
  const app = new Hono();
  const sockets = mountSpawner(app, {
    links: {
      of: () => link,
      machineOfToken: (token) => (token === "t0ken" ? "local" : undefined),
    },
    processes,
  });
  const server = serve({ fetch: app.fetch, port: 0 });
  sockets.injectWebSocket(server);
  await new Promise((done) => server.once("listening", done));
  const { port } = server.address() as AddressInfo;
  const child = spawn(process.execPath, [spawner], {
    stdio: "ignore",
    env: {
      ...process.env,
      FELIS_SPAWNER_URL: `ws://127.0.0.1:${port}/spawner`,
      FELIS_SPAWNER_TOKEN_FILE: join(dir, "token"),
      FELIS_COMPUTER_IMAGE: image,
      FELIS_COMPUTER_NETWORK: "bridge",
    },
  });
  for (let tries = 0; tries < 100 && !link.connected(); tries += 1) {
    await new Promise((done) => setTimeout(done, 100));
  }
  return { server, child };
}

describe.skipIf(!image)("Playwright MCP in a real computer", () => {
  const link = createSpawnerLink({});
  const relay = createProcessRelay();
  const pool = createMcpPool({
    resolve: (_workspace, name) => name,
    openProcess: computerProcess(relay, link),
    logger: pino({ level: "silent" }),
  });
  let server: ServerType;
  let child: ChildProcess;
  let dir: string;

  async function run(command: string): Promise<string> {
    const ran = await link.request({
      type: "exec",
      computerId,
      seat,
      command,
      timeoutMs: 20_000,
    });
    return JSON.stringify(ran);
  }

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "felis-browser-live-"));
    ({ server, child } = await startPlant(dir, link, relay));
    await link.request({
      type: "computer.start",
      computerId,
      localNetwork: true,
      memoryBytes: 2 ** 31,
    });
  }, 120_000);

  afterAll(async () => {
    await pool.close();
    await link.request({
      type: "computer.remove",
      computerId,
      keepFiles: false,
    });
    child.kill();
    server.close();
    await rm(dir, { recursive: true, force: true });
  }, 60_000);

  test("opens a page on the computer's screen and reads it", async () => {
    const tools = await pool.listTools(target);
    expect(tools.map((tool) => tool.name)).toContain("browser_snapshot");
    await pool.callTool(target, "browser_navigate", {
      url: "data:text/html,<h1>Bonjour depuis le computer</h1>",
    });
    const page = await pool.callTool(target, "browser_snapshot", {});
    expect(JSON.stringify(page)).toContain("Bonjour depuis le computer");
  }, 120_000);

  test("keeps the server's secrets and profile from the agent", async () => {
    // Assembled in the shell: the command line must not match itself.
    const environ = await run(
      "cat /proc/[0-9]*/environ 2>/dev/null | tr '\\0' '\\n' | grep -c 'probe-secret''-value'",
    );
    expect(environ).toContain('"stdout":"0\\n"');
    expect(await run("ls /seats/1/mcp/browser")).toContain("Permission denied");
  }, 60_000);
});
