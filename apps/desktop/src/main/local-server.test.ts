import { EventEmitter } from "node:events";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { localMacDir, macDir, macFiles } from "./mac-link.ts";

type FakeProcess = EventEmitter & {
  pid: number;
  stdout: null;
  stderr: null;
  killed: boolean;
  postMessage(message: unknown): void;
  kill(): void;
};

const state = vi.hoisted(() => ({
  forked: [] as Array<{
    entry: string;
    env: Record<string, string | undefined>;
    child: FakeProcess;
  }>,
  exitOnFork: false,
  exitOnKill: true,
}));

class Process extends EventEmitter implements FakeProcess {
  pid = 5000 + state.forked.length;
  stdout = null;
  stderr = null;
  killed = false;

  postMessage(): void {}

  kill(): void {
    if (this.killed) return;
    this.killed = true;
    if (state.exitOnKill) queueMicrotask(() => this.emit("exit", 0));
  }
}

vi.mock("electron", () => ({
  app: { isPackaged: false, getVersion: () => "0.0.0" },
  utilityProcess: {
    fork: (
      entry: string,
      _args: string[],
      options: { env: Record<string, string | undefined> },
    ) => {
      const child = new Process();
      state.forked.push({ entry, env: options.env, child });
      if (state.exitOnFork) queueMicrotask(() => child.emit("exit", 1));
      return child;
    },
  },
}));

const { LocalServer } = await import("./local-server.ts");

let dir: string;
let busy: Server | undefined;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "felis-local-server-"));
  state.forked = [];
  state.exitOnFork = false;
  state.exitOnKill = true;
  vi.stubGlobal(
    "fetch",
    async () =>
      new Response(JSON.stringify({ status: "ok", name: "felis" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
  );
});

afterEach(async () => {
  vi.unstubAllGlobals();
  if (busy !== undefined) {
    await new Promise<void>((done) => busy?.close(() => done()));
    busy = undefined;
  }
  await rm(dir, { recursive: true, force: true });
});

test("concurrent starts share one server and one spawner", async () => {
  const local = new LocalServer(join(dir, "local"));
  const [first, second] = await Promise.all([local.start(), local.start()]);
  expect(first).toBe(second);
  expect(
    state.forked.filter((item) => item.env.FELIS_LISTEN !== undefined),
  ).toHaveLength(1);
  const computers = state.forked.filter(
    (item) => item.env.FELIS_COMPUTER_IMAGE !== undefined,
  );
  expect(computers).toHaveLength(1);
  expect(computers[0]?.env.FELIS_COMPUTER_IMAGE).toBe(
    "ghcr.io/thx-42/felis-computer:latest",
  );
  await local.stopped();
});

test("a stored busy port is replaced by a new free port", async () => {
  busy = createServer();
  await new Promise<void>((done) => busy?.listen(0, "127.0.0.1", done));
  const address = busy.address();
  if (address === null || typeof address === "string") {
    throw new Error("no port was given");
  }
  const localDir = join(dir, "local");
  await mkdir(localDir, { recursive: true });
  await writeFile(
    join(localDir, "local.json"),
    JSON.stringify({ port: address.port }),
  );
  const old = macFiles(macDir(dir, `http://localhost:${address.port}`));
  await mkdir(old.projects, { recursive: true });
  await writeFile(old.token, "paired");
  await writeFile(old.folders, "[]");
  await writeFile(join(old.projects, "work"), "kept");
  const local = new LocalServer(localDir);
  const origin = await local.start();
  expect(origin).not.toBe(`http://localhost:${address.port}`);
  const files = macFiles(localMacDir(dir));
  expect(await readFile(files.token, "utf8")).toBe("paired");
  expect(await readFile(files.folders, "utf8")).toBe("[]");
  expect(await readFile(join(files.projects, "work"), "utf8")).toBe("kept");
  const saved = JSON.parse(
    await readFile(join(localDir, "local.json"), "utf8"),
  ) as { port: number };
  expect(saved.port).toBe(Number(new URL(origin).port));
  const server = state.forked.find(
    (item) => item.env.FELIS_LISTEN !== undefined,
  );
  expect(server?.env.FELIS_LISTEN).toBe(`127.0.0.1:${saved.port}`);
  await local.stopped();
});

test("an exited child is not mistaken for a healthy unrelated process", async () => {
  state.exitOnFork = true;
  const local = new LocalServer(join(dir, "local"));
  await expect(local.start()).rejects.toThrow("stopped before it answered");
  local.stop();
});

test("stopped stops waiting after its bounded timeout", async () => {
  state.exitOnKill = false;
  const local = new LocalServer(join(dir, "local"));
  await local.start();
  const began = Date.now();
  await local.stopped(20);
  expect(Date.now() - began).toBeLessThan(500);
  for (const item of state.forked) item.child.emit("exit", 0);
});

test("stop during an in-flight start prevents spawning children afterwards", async () => {
  const local = new LocalServer(join(dir, "local"));
  const starting = local.start();
  local.stop();
  await expect(starting).rejects.toThrow("stopped");
  expect(state.forked).toHaveLength(0);
});
