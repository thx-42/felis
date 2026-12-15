import type { AddressInfo } from "node:net";
import {
  defaultLocale,
  type SpawnerRequest,
  workspaceSchema,
} from "@felis/shared";
import { type ServerType, serve } from "@hono/node-server";
import { eq } from "drizzle-orm";
import pino from "pino";
import { afterEach, beforeEach, expect, test } from "vitest";
import WebSocket from "ws";
import { createSignedInApp, testOrigin } from "../api/testing.ts";
import { project } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { ensureLocalMachine } from "../machines/local-machine.ts";
import type { SpawnerLink } from "./link.ts";
import { createProcessRelay } from "./process-relay.ts";
import { mountSpawner } from "./spawner-route.ts";
import { mountTerminal } from "./terminal-route.ts";

type Server = Awaited<ReturnType<typeof createSignedInApp>>;

const token = "spawner-token";
let server: Server;
let http: ServerType;
let port = 0;
let requests: SpawnerRequest[] = [];
const echoes: WebSocket[] = [];

/** The spawner of the test: on `terminal.open` it joins the relay and echoes. */
const link = {
  connected: () => true,
  async request(request: SpawnerRequest) {
    requests.push(request);
    if (request.type === "project.terminal.open") {
      const socket = new WebSocket(
        `ws://127.0.0.1:${port}/spawner/process/${request.sessionId}`,
        { headers: { authorization: `Bearer ${token}` } },
      );
      echoes.push(socket);
      socket.on("message", (data: Buffer) => socket.send(data));
      await new Promise((done) => socket.once("open", done));
    }
    return {};
  },
} as unknown as SpawnerLink;

const links = {
  of: () => link,
  machineOfToken: (given: string) => (given === token ? "local" : undefined),
};

beforeEach(async () => {
  requests = [];
  const processes = createProcessRelay();
  server = await createSignedInApp({
    mount(app, { auth, db }) {
      const sockets = mountSpawner(app, { links, processes });
      mountTerminal(app, sockets.upgradeWebSocket, {
        auth,
        origin: testOrigin,
        db,
        links,
        processes,
        logger: pino({ level: "silent" }),
        sessionCheckMs: 25,
      });
      http = serve({ fetch: app.fetch, port: 0 });
      sockets.injectWebSocket(http);
    },
  });
  port = (http.address() as AddressInfo).port;
});

afterEach(async () => {
  for (const socket of echoes.splice(0)) socket.terminate();
  http.close();
  await server.cleanup();
});

async function terminalUrl(state: "running" | "stopped") {
  ensureLocalMachine(
    server.db,
    translate(defaultLocale, "machines:local.name"),
  );
  const made = await server.browser.post("/api/workspaces", {
    name: "Maison",
    icon: "M",
    locale: "fr",
    timezone: "Europe/Paris",
  });
  const workspaceId = workspaceSchema.parse(await made.json()).id;
  const created = await server.browser.post(
    `/api/workspaces/${workspaceId}/projects`,
    {
      name: "kumo-web",
      machineId: "local",
      source: { kind: "empty" },
      size: "medium",
    },
  );
  const { id } = (await created.json()) as { id: string };
  server.db.update(project).set({ state }).where(eq(project.id, id)).run();
  return `ws://127.0.0.1:${port}/api/workspaces/${workspaceId}/projects/${id}/terminal?cols=100&rows=30`;
}

function connect(url: string, origin = testOrigin) {
  return new WebSocket(url, {
    headers: { cookie: server.browser.cookie(), origin },
  });
}

function refusedStatus(socket: WebSocket) {
  return new Promise<number>((done) =>
    socket.once("unexpected-response", (_request, response) =>
      done(response.statusCode ?? 0),
    ),
  );
}

test("relays the typed bytes to the shell and its output back", async () => {
  const socket = connect(await terminalUrl("running"));
  const heard = new Promise<string>((done) =>
    socket.on("message", (data: Buffer) => done(data.toString())),
  );
  await new Promise((done) => socket.once("open", done));
  socket.send(Buffer.from("ls"));
  expect(await heard).toBe("ls");
  expect(
    requests.find((r) => r.type === "project.terminal.open"),
  ).toMatchObject({ cols: 100, rows: 30 });
  socket.close();
});

test("a resize message reaches the spawner", async () => {
  const socket = connect(await terminalUrl("running"));
  await new Promise((done) => socket.once("open", done));
  socket.send(JSON.stringify({ type: "resize", cols: 120, rows: 40 }));
  await expect
    .poll(() => requests.find((r) => r.type === "project.terminal.resize"))
    .toMatchObject({ cols: 120, rows: 40 });
  socket.close();
});

test("a stopped project is refused", async () => {
  const socket = connect(await terminalUrl("stopped"));
  const status = await refusedStatus(socket);
  expect(status).toBeGreaterThanOrEqual(400);
  expect(requests).toEqual([]);
});

test("refuses a page of another origin, and closes once the person signs out", async () => {
  const url = await terminalUrl("running");
  const foreign = connect(url, "http://localhost:3000");
  expect(await refusedStatus(foreign)).toBe(403);
  expect(requests).toEqual([]);

  const socket = connect(url);
  await new Promise((done) => socket.once("open", done));
  const closed = new Promise<number>((done) => socket.once("close", done));
  await server.browser.post("/api/auth/sign-out", {});
  expect(await closed).toBe(1008);
}, 10_000);

// A browser sends no Origin on a same-origin GET: the guard is the socket's own.
test("leaves the rest of the API open to a request without an Origin", async () => {
  const response = await server.app.request(`${testOrigin}/api/me`, {
    headers: { cookie: server.browser.cookie() },
  });
  expect(response.status).toBe(200);
});
