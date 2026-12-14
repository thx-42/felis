import type { AddressInfo } from "node:net";
import { type ServerType, serve } from "@hono/node-server";
import { Hono } from "hono";
import { afterEach, expect, test } from "vitest";
import WebSocket from "ws";
import { createSpawnerLink, type SpawnerLink } from "./link.ts";
import { mountSpawner } from "./spawner-route.ts";
import { turnSignal } from "./turn-signal.ts";

let server: ServerType | undefined;
let spawner: WebSocket | undefined;

afterEach(() => {
  spawner?.close();
  server?.close();
});

/** A real server with the spawner route, and its link. */
async function listen(onStates = (_states: unknown) => undefined) {
  const link = createSpawnerLink({ marginMs: 2000, onStates });
  const app = new Hono();
  const { injectWebSocket: inject } = mountSpawner(app, {
    links: {
      of: () => link,
      machineOfToken: (token) => (token === "s3cret" ? "local" : undefined),
    },
  });
  const started = serve({ fetch: app.fetch, port: 0 });
  inject(started);
  server = started;
  await new Promise((done) => started.once("listening", done));
  const { port } = started.address() as AddressInfo;
  return { link, url: `ws://127.0.0.1:${port}/spawner` };
}

/** A stand-in spawner that answers each request with `reply`. */
async function connect(
  url: string,
  token: string,
  reply: (request: { id: string; type: string }) => unknown,
) {
  const socket = new WebSocket(url, {
    headers: { authorization: `Bearer ${token}` },
  });
  socket.on("message", (data) => {
    const request = JSON.parse(data.toString()) as { id: string; type: string };
    socket.send(JSON.stringify(reply(request)));
  });
  await new Promise<void>((done, fail) => {
    socket.once("error", fail);
    socket.once("open", () => done());
    socket.once("unexpected-response", (_req, res) =>
      fail(new Error(String(res.statusCode))),
    );
  });
  spawner = socket;
}

async function connected(link: SpawnerLink) {
  for (let tries = 0; tries < 50 && !link.connected(); tries += 1) {
    await new Promise((done) => setTimeout(done, 10));
  }
}

test("refuses a spawner without the shared token", async () => {
  const { url } = await listen();
  await expect(connect(url, "wrong", () => null)).rejects.toThrow("401");
});

test("sends a request and returns the spawner's checked result", async () => {
  const { link, url } = await listen();
  await connect(url, "s3cret", ({ id }) => ({
    id,
    ok: true,
    result: {
      exitCode: 0,
      stdout: "hi\n",
      stderr: "",
      truncated: false,
      timedOut: false,
      durationMs: 3,
    },
  }));
  await connected(link);
  const result = await link.request({
    type: "exec",
    computerId: "c1",
    seat: { number: 1, name: "milo", inherits: false },
    command: "echo hi",
    timeoutMs: 1000,
  });
  expect(result.stdout).toBe("hi\n");
});

test("turns an error reply or a malformed result into an error", async () => {
  const { link, url } = await listen();
  let calls = 0;
  await connect(url, "s3cret", ({ id }) => {
    calls += 1;
    return calls === 1
      ? { id, ok: false, error: { code: "NOT_FOUND", message: "Absent." } }
      : { id, ok: true, result: { state: "flying" } };
  });
  await connected(link);
  const stop = { type: "computer.stop", computerId: "c1" } as const;
  await expect(link.request(stop)).rejects.toThrow("Absent.");
  await expect(link.request(stop)).rejects.toThrow("Réponse invalide");
});

test("passes on the states the spawner reports when it connects", async () => {
  const seen: unknown[] = [];
  const { url } = await listen((states) => void seen.push(states));
  await connect(url, "s3cret", () => null);
  spawner?.send(
    JSON.stringify({
      type: "hello",
      version: 1,
      computers: [{ computerId: "c1", state: "running" }],
    }),
  );
  for (let tries = 0; tries < 50 && seen.length === 0; tries += 1) {
    await new Promise((done) => setTimeout(done, 10));
  }
  expect(seen).toEqual([[{ computerId: "c1", state: "running" }]]);
});

test("fails pending requests when the spawner goes away", async () => {
  const { link, url } = await listen();
  await connect(url, "s3cret", () => null);
  await connected(link);
  const pending = link.request({ type: "computer.inspect", computerId: "c1" });
  spawner?.close();
  await expect(pending).rejects.toThrow("spawner n’est pas connecté");
  await expect(
    link.request({ type: "computer.inspect", computerId: "c1" }),
  ).rejects.toThrow("spawner n’est pas connecté");
});

test("stopping a turn asks the spawner to kill its command", async () => {
  const { link, url } = await listen();
  const heard: { id: string; type: string; target?: string }[] = [];
  await connect(url, "s3cret", (request) => {
    heard.push(request);
    // The command itself only answers once it was told to stop.
    if (request.type !== "exec.cancel") return {};
    const result = {
      exitCode: 137,
      stdout: "",
      stderr: "",
      truncated: false,
      timedOut: false,
      durationMs: 1,
    };
    return { id: heard[0]?.id, ok: true, result };
  });
  await connected(link);
  const turn = new AbortController();

  const running = turnSignal.run(turn.signal, () =>
    link.request({
      type: "project.exec",
      projectId: "p",
      command: "sleep 30",
      timeoutMs: 60_000,
    }),
  );
  setTimeout(() => turn.abort(), 100);

  expect((await running).exitCode).toBe(137);
  expect(heard[1]).toMatchObject({
    type: "exec.cancel",
    target: heard[0]?.id,
  });
});
