import { randomBytes } from "node:crypto";
import type { AddressInfo } from "node:net";
import { createServer, type Socket, type Server as TcpServer } from "node:net";
import type { Duplex } from "node:stream";
import pino from "pino";
import { afterEach, expect, test } from "vitest";
import { machine, workspace } from "../db/schema.ts";
import { createTestDatabase } from "../db/testing.ts";
import { personWithItem } from "../safe/testing-items.ts";
import { createSecretRegistry } from "../secret-registry.ts";
import { createVault } from "../vault/vault.ts";
import {
  createMachineTunnels,
  type MachineTunnels,
  nodeTunnelPort,
} from "./machine-tunnels.ts";
import { newEd25519Pair, type SshKeyPair } from "./ssh-keys.ts";
import { startTestSshServer, type TestSshServer } from "./ssh-testing.ts";

const logger = pino({ level: "silent" });
const workspaceId = "ws";
const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(check: () => boolean, timeoutMs = 5_000): Promise<void> {
  const started = Date.now();
  while (!check()) {
    if (Date.now() - started > timeoutMs) {
      throw new Error("Timed out waiting for the condition");
    }
    await sleep(20);
  }
}

/** A real TCP server that echoes every byte back. */
async function startEcho(): Promise<{
  port: number;
  close: () => Promise<void>;
}> {
  const sockets = new Set<Socket>();
  const server: TcpServer = createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.pipe(socket);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    port,
    close: () =>
      new Promise<void>((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve());
      }),
  };
}

type Fixture = {
  ssh: TestSshServer;
  tunnels: MachineTunnels;
};

type FixtureOptions = {
  ssh?: TestSshServer;
  fingerprint?: string;
  port?: number;
  hostKey?: SshKeyPair;
  clientKey?: SshKeyPair;
};

/** A machine row, its vault key and the tunnels under test. */
async function startFixture(
  echoPort: number,
  options: FixtureOptions = {},
): Promise<Fixture> {
  const database = await createTestDatabase();
  cleanups.push(database.cleanup);
  database.db
    .insert(workspace)
    .values({
      id: workspaceId,
      name: "Maison",
      icon: "M",
      locale: "fr",
      timezone: "Europe/Paris",
      createdAt: new Date(),
    })
    .run();
  const vault = createVault({
    db: database.db,
    key: randomBytes(32),
    registry: createSecretRegistry(),
  });
  const ssh =
    options.ssh ??
    (await startTestSshServer({
      ...(options.port !== undefined && { port: options.port }),
      ...(options.hostKey && { hostKey: options.hostKey }),
      ...(options.clientKey && { clientKey: options.clientKey }),
    }));
  cleanups.push(ssh.close);
  const keyRef = personWithItem(
    { db: database.db, crypto: vault },
    {
      workspaceId,
      userId: "teo",
      name: "deploy",
      fields: { kind: "secret", genre: "ssh", value: ssh.clientKey },
    },
  );
  const now = new Date();
  database.db
    .insert(machine)
    .values({
      id: "A",
      name: "A",
      kind: "ssh",
      state: "offline",
      host: "127.0.0.1",
      port: ssh.port,
      username: "dev",
      keyRef,
      workspaceId,
      hostKeyFingerprint: options.fingerprint ?? ssh.fingerprint,
      updatedAt: now,
      createdAt: now,
    })
    .run();
  const tunnels = createMachineTunnels({
    db: database.db,
    vault,
    serverPort: echoPort,
    logger,
    retry: { firstMs: 50, maxMs: 200 },
  });
  cleanups.push(tunnels.stop);
  return { ssh, tunnels };
}

async function startEchoFixture(
  options: FixtureOptions = {},
): Promise<Fixture & { echoPort: number }> {
  const echo = await startEcho();
  cleanups.push(echo.close);
  return { ...(await startFixture(echo.port, options)), echoPort: echo.port };
}

/** Writes to the forwarded channel and returns what comes back. */
function echo(stream: Duplex, payload: string): Promise<string> {
  return new Promise((resolve, reject) => {
    let received = "";
    stream.setEncoding("utf8");
    stream.on("data", (chunk: string) => {
      received += chunk;
      if (received.length >= payload.length) resolve(received);
    });
    stream.on("error", reject);
    stream.write(payload);
  });
}

test("ensure opens the reverse forward and bridges it to the HTTP port", async () => {
  const { ssh, tunnels } = await startEchoFixture();

  tunnels.ensure("A");
  await waitFor(() => tunnels.isOpen("A"));

  expect(ssh.forwards).toEqual([
    { bindAddr: "127.0.0.1", bindPort: nodeTunnelPort },
  ]);
  const stream = await ssh.openForwarded();
  try {
    expect(await echo(stream, "ping")).toBe("ping");
  } finally {
    stream.destroy();
  }
});

test("ensure called again while connecting opens one SSH session", async () => {
  const { ssh, tunnels } = await startEchoFixture();

  tunnels.ensure("A");
  tunnels.ensure("A");
  tunnels.ensure("A");
  await waitFor(() => tunnels.isOpen("A"));
  await sleep(100);

  expect(ssh.connections).toBe(1);
});

test("reopens the tunnel by itself after the SSH server comes back", async () => {
  const hostKey = newEd25519Pair();
  const clientKey = newEd25519Pair();
  const first = await startTestSshServer({ hostKey, clientKey });
  const { tunnels } = await startFixture(await echoPort(), {
    ssh: first,
    port: first.port,
    hostKey,
    clientKey,
  });

  tunnels.ensure("A");
  await waitFor(() => tunnels.isOpen("A"));
  await first.close();
  await waitFor(() => !tunnels.isOpen("A"));

  const second = await startTestSshServer({
    port: first.port,
    hostKey,
    clientKey,
  });
  cleanups.push(second.close);
  await waitFor(() => tunnels.isOpen("A"));
  expect(second.forwards).toEqual([
    { bindAddr: "127.0.0.1", bindPort: nodeTunnelPort },
  ]);
});

test("a different fingerprint never opens, and is not retried", async () => {
  const { ssh, tunnels } = await startEchoFixture({
    fingerprint: `SHA256:${"A".repeat(43)}`,
  });

  tunnels.ensure("A");
  await sleep(300);

  expect(tunnels.isOpen("A")).toBe(false);
  expect(ssh.connections).toBe(1);
  expect(ssh.forwards).toHaveLength(0);
});

test("stop closes everything and no longer reconnects", async () => {
  const { ssh, tunnels } = await startEchoFixture();
  tunnels.ensure("A");
  await waitFor(() => tunnels.isOpen("A"));
  const connections = ssh.connections;

  await tunnels.stop();
  expect(tunnels.isOpen("A")).toBe(false);
  tunnels.ensure("A");
  await sleep(300);

  expect(ssh.connections).toBe(connections);
  expect(tunnels.isOpen("A")).toBe(false);
});

/** An echo server for the tunnel's local HTTP port. */
async function echoPort(): Promise<number> {
  const echo = await startEcho();
  cleanups.push(echo.close);
  return echo.port;
}
