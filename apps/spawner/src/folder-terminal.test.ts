import { mkdtemp, realpath, rm } from "node:fs/promises";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import type WebSocket from "ws";
import { WebSocketServer } from "ws";
import {
  closeFolderTerminals,
  openFolderTerminal,
  resizeFolderTerminal,
} from "./folder-terminal.ts";
import { openFolderTunnel } from "./folder-tunnel.ts";

let dir: string;
let sockets: WebSocketServer;
let tcp: Server | undefined;

beforeEach(async () => {
  dir = await realpath(await mkdtemp(join(tmpdir(), "felis-term-")));
  sockets = new WebSocketServer({ port: 0 });
});

afterEach(async () => {
  tcp?.close();
  tcp = undefined;
  for (const client of sockets.clients) client.terminate();
  sockets.close();
  await rm(dir, { recursive: true, force: true });
});

function urlOf(): string {
  const address = sockets.address();
  if (address === null || typeof address === "string") {
    throw new Error("unexpected address");
  }
  return `ws://127.0.0.1:${address.port}`;
}

/** The next socket the spawner opens, with what it has sent so far. */
function joined(): Promise<{ socket: WebSocket; seen: () => string }> {
  return new Promise((resolve) => {
    sockets.once("connection", (socket) => {
      let text = "";
      socket.on("message", (data: Buffer) => {
        text += data.toString("utf8");
      });
      resolve({ socket, seen: () => text });
    });
  });
}

async function until(check: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (check()) return;
    await new Promise((done) => setTimeout(done, 50));
  }
  throw new Error("Timed out waiting for the expected output.");
}

test("a terminal runs a real shell in the project folder and can be resized", async () => {
  const peer = joined();
  await openFolderTerminal(
    { folder: dir, env: { ...process.env, SHELL: "/bin/bash", FOO: "bar" } },
    {
      spawnerUrl: urlOf(),
      token: "t",
      projectId: "p1",
      sessionId: "s1",
      cols: 80,
      rows: 24,
    },
  );
  const { socket, seen } = await peer;

  socket.send(Buffer.from("echo at-$(pwd)-$FOO\n"));
  await until(() => seen().includes(`at-${dir}-bar`));

  await resizeFolderTerminal("s1", 100, 30);
  socket.send(Buffer.from("stty size\n"));
  await until(() => seen().includes("30 100"));
});

test("resizing a terminal that is not open says so", async () => {
  await expect(resizeFolderTerminal("nope", 80, 24)).rejects.toThrow(
    /not open/,
  );
});

test("closing terminals kills the open ones", async () => {
  const peer = joined();
  await openFolderTerminal(
    { folder: dir, env: { ...process.env, SHELL: "/bin/bash" } },
    {
      spawnerUrl: urlOf(),
      token: "t",
      projectId: "p1",
      sessionId: "closing",
      cols: 80,
      rows: 24,
    },
  );
  await peer;

  closeFolderTerminals();

  await expect(resizeFolderTerminal("closing", 80, 24)).rejects.toThrow(
    /not open/,
  );
});

test("a tunnel carries bytes both ways to a port of this computer", async () => {
  tcp = createServer((connection) => {
    connection.on("data", (chunk) => connection.write(`echo:${chunk}`));
  });
  await new Promise<void>((done) => tcp?.listen(0, "127.0.0.1", done));
  const address = tcp.address();
  if (address === null || typeof address === "string")
    throw new Error("no port");

  const peer = joined();
  await openFolderTunnel({
    spawnerUrl: urlOf(),
    token: "t",
    projectId: "p1",
    port: address.port,
    sessionId: "s2",
  });
  const { socket, seen } = await peer;

  socket.send(Buffer.from("ping"));
  await until(() => seen() === "echo:ping");
});

test("a tunnel to a port nobody listens on says what to do", async () => {
  const free = createServer();
  await new Promise<void>((done) => free.listen(0, "127.0.0.1", done));
  const address = free.address();
  if (address === null || typeof address === "string")
    throw new Error("no port");
  const { port } = address;
  await new Promise((done) => free.close(done));

  await expect(
    openFolderTunnel({
      spawnerUrl: urlOf(),
      token: "t",
      projectId: "p1",
      port,
      sessionId: "s3",
    }),
  ).rejects.toThrow(/Start the project's server/);
});
