import { type SpawnerMessage, spawnerRequestSchema } from "@felis/shared";
import WebSocket from "ws";
import { dispatch, type Openers } from "./dispatch.ts";
import type { DockerDriver } from "./docker-driver.ts";
import type { GitBridges } from "./git-bridge.ts";
import type { HostBridge } from "./host-bridge.ts";

export type Log = (message: string, detail?: unknown) => void;

const maxDelayMs = 30_000;
/** How long the server may stay away before it is worth a warning. */
const defaultPatienceMs = 60_000;

/**
 * A server that starts or restarts is expected: waiting for it is said once,
 * and only a long absence is reported with its cause.
 */
function createWaiting(log: Log, patienceMs: number) {
  let since: number | undefined;
  let warned = false;
  let cause: unknown;
  return {
    failed(error: unknown) {
      cause = error;
    },
    closed() {
      if (since === undefined) {
        since = Date.now();
        log("Waiting for the server…");
      } else if (!warned && Date.now() - since >= patienceMs) {
        warned = true;
        log("The server still does not answer: check that it runs.", cause);
      }
    },
    connected() {
      since = undefined;
      warned = false;
      cause = undefined;
      log("Connected to the server.");
    },
  };
}

function send(socket: WebSocket, message: SpawnerMessage): boolean {
  if (socket.readyState !== WebSocket.OPEN) return false;
  socket.send(JSON.stringify(message));
  return true;
}

async function hello(socket: WebSocket, link: Link) {
  const { driver, log } = link;
  try {
    const computers = await driver.list();
    send(socket, {
      type: "hello",
      version: 1,
      computers,
      ...(link.host === undefined ? {} : { host: true }),
    });
  } catch (error) {
    log("Docker does not answer: check the mounted socket.", error);
    socket.close(1011, "docker");
  }
}

type Link = {
  url: string;
  token: string;
  driver: DockerDriver;
  git: GitBridges;
  log: Log;
  host?: HostBridge | undefined;
};

function onMessage(socket: WebSocket, link: Link) {
  const { driver, log } = link;
  const openers: Openers = {
    screen: ({ computerId, seat, sessionId }) =>
      driver.openScreen({
        spawnerUrl: link.url,
        token: link.token,
        computerId,
        seat,
        sessionId,
      }),
    process: (request) =>
      driver.openProcess({
        spawnerUrl: link.url,
        token: link.token,
        computerId: request.computerId,
        seat: request.seat,
        desktop: request.desktop,
        sessionId: request.sessionId,
        command: request.command,
        env: request.env,
      }),
    port: (request) =>
      driver.openPortTunnel({
        spawnerUrl: link.url,
        token: link.token,
        projectId: request.projectId,
        port: request.port,
        sessionId: request.sessionId,
      }),
    terminal: (request) =>
      driver.openTerminal({
        spawnerUrl: link.url,
        token: link.token,
        projectId: request.projectId,
        sessionId: request.sessionId,
        cols: request.cols,
        rows: request.rows,
      }),
  };
  return (data: WebSocket.RawData) => {
    let raw: unknown;
    try {
      raw = JSON.parse(data.toString());
    } catch {
      log("Unreadable message from the server, ignored.");
      return;
    }
    const request = spawnerRequestSchema.safeParse(raw);
    if (!request.success) {
      log("Invalid request from the server, ignored.", request.error.issues);
      return;
    }
    void dispatch(
      { driver, openers, git: link.git, host: link.host },
      request.data,
    ).then((reply) => send(socket, reply));
  };
}

/**
 * Keeps one connection to the server, which the spawner opens itself: it
 * reconnects with a growing delay, and stops when `signal` aborts.
 */
export function connect(input: {
  url: string;
  token: string;
  driver: DockerDriver;
  git: GitBridges;
  log: Log;
  host?: HostBridge | undefined;
  signal: AbortSignal;
  patienceMs?: number;
}): void {
  let delay = 1000;
  let reconnect: ReturnType<typeof setTimeout> | undefined;
  const clearReconnect = () => {
    if (reconnect === undefined) return;
    clearTimeout(reconnect);
    reconnect = undefined;
  };
  input.signal.addEventListener("abort", clearReconnect, { once: true });
  const waiting = createWaiting(
    input.log,
    input.patienceMs ?? defaultPatienceMs,
  );
  const open = () => {
    if (input.signal.aborted) return;
    const socket = new WebSocket(input.url, {
      headers: { authorization: `Bearer ${input.token}` },
    });
    const stop = () => socket.close(1001, "shutdown");
    input.signal.addEventListener("abort", stop, { once: true });
    socket.on("open", () => {
      delay = 1000;
      waiting.connected();
      input.git.attach((ask) => send(socket, ask));
      void hello(socket, input);
    });
    socket.on("message", onMessage(socket, input));
    socket.on("error", waiting.failed);
    socket.on("close", () => {
      input.signal.removeEventListener("abort", stop);
      input.git.attach(undefined);
      if (input.signal.aborted) return;
      waiting.closed();
      clearReconnect();
      reconnect = setTimeout(() => {
        reconnect = undefined;
        open();
      }, delay);
      reconnect.unref();
      delay = Math.min(delay * 2, maxDelayMs);
    });
  };
  open();
}
