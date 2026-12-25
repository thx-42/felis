import { type ChildProcess, spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { type ServerType, serve } from "@hono/node-server";
import { Hono } from "hono";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createSpawnerLink, type SpawnerLink } from "./link.ts";
import { mountSpawner } from "./spawner-route.ts";

const enabled = process.env.FELIS_TEST_DOCKER === "1";
const image = process.env.FELIS_COMPUTER_IMAGE ?? "felis-computer";
const seat = { number: 1, name: "milo", inherits: false };
const computerId = `link-${process.pid}`;
const main = fileURLToPath(
  new URL("../../../spawner/src/main.ts", import.meta.url),
);

function startSpawner(port: number, tokenFile: string): ChildProcess {
  return spawn("node", [main], {
    stdio: "ignore",
    env: {
      ...process.env,
      FELIS_SPAWNER_URL: `ws://127.0.0.1:${port}/spawner`,
      FELIS_SPAWNER_TOKEN_FILE: tokenFile,
      FELIS_COMPUTER_IMAGE: image,
      FELIS_COMPUTER_NETWORK: "bridge",
    },
  });
}

function testLinks(link: SpawnerLink) {
  return {
    of: () => link,
    machineOfToken: (given: string) =>
      given === "t0ken" ? "local" : undefined,
  };
}

/** The real spawner process, driving the real Docker, linked to a real server. */
describe.skipIf(!enabled)("spawner process, on a real Docker", () => {
  const link = createSpawnerLink({});
  let server: ServerType;
  let child: ChildProcess;
  let dir: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "felis-spawner-"));
    await writeFile(join(dir, "token"), "t0ken\n");
    const app = new Hono();
    const sockets = mountSpawner(app, { links: testLinks(link) });
    server = serve({ fetch: app.fetch, port: 0 });
    sockets.injectWebSocket(server);
    await new Promise((done) => server.once("listening", done));
    const { port } = server.address() as AddressInfo;
    child = startSpawner(port, join(dir, "token"));
    for (let tries = 0; tries < 100 && !link.connected(); tries += 1) {
      await new Promise((done) => setTimeout(done, 100));
    }
  }, 120_000);

  afterAll(async () => {
    await link.request({
      type: "computer.remove",
      computerId,
      keepFiles: false,
    });
    child.kill();
    server.close();
    await rm(dir, { recursive: true, force: true });
  });

  test("starts a computer, runs a command and writes a file", async () => {
    expect(link.connected()).toBe(true);
    expect(
      await link.request({
        type: "computer.start",
        computerId,
        localNetwork: true,
        memoryBytes: 2 ** 30,
      }),
    ).toEqual({
      state: "running",
    });
    const ran = await link.request({
      type: "exec",
      computerId,
      seat,
      command: "echo $HOME",
      timeoutMs: 10_000,
    });
    expect(ran).toMatchObject({ stdout: "/seats/1/home\n", exitCode: 0 });
    await link.request({
      type: "file.write",
      computerId,
      seat,
      path: "a/b.txt",
      content: "ok",
    });
    expect(
      await link.request({
        type: "file.read",
        computerId,
        seat,
        path: "a/b.txt",
        maxBytes: 100,
      }),
    ).toEqual({ content: "ok", truncated: false });
  });
});
