import type { AddressInfo } from "node:net";
import { afterEach, expect, test, vi } from "vitest";
import { WebSocketServer } from "ws";
import { connect } from "./connection.ts";
import type { DockerDriver } from "./docker-driver.ts";
import { createGitBridges } from "./git-bridge.ts";

const stops: (() => void)[] = [];

afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  vi.useRealTimers();
});

async function listen(port: number): Promise<WebSocketServer> {
  const server = new WebSocketServer({ port, host: "127.0.0.1" });
  await new Promise<void>((resolve) => server.once("listening", resolve));
  stops.push(() => server.close());
  return server;
}

/** A port nobody listens on, until the test starts the server there. */
async function freePort(): Promise<number> {
  const server = await listen(0);
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

function startSpawner(
  port: number,
  patienceMs?: number,
  stopping = new AbortController(),
) {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  const lines: { message: string; detail: unknown }[] = [];
  stops.push(() => stopping.abort());
  connect({
    url: `ws://127.0.0.1:${port}`,
    token: "token",
    driver: { list: async () => [] } as unknown as DockerDriver,
    git: createGitBridges({
      open: () => Promise.reject(new Error("no Docker in this test")),
      log: () => undefined,
    }),
    log: (message, detail) => lines.push({ message, detail }),
    signal: stopping.signal,
    ...(patienceMs === undefined ? {} : { patienceMs }),
  });
  return lines;
}

const until = (check: () => void) =>
  vi.waitFor(check, { timeout: 8000, interval: 50 });

// Only advance the backoff. Wait for the real socket to close before
// checking the log or starting the next attempt.
async function retryWhileOffline() {
  vi.advanceTimersToNextTimer();
  await until(() => expect(vi.getTimerCount()).toBe(1));
}

test("waits quietly for a server that is still starting", async () => {
  const port = await freePort();
  const lines = startSpawner(port);
  await until(() => expect(lines).toHaveLength(1));
  await retryWhileOffline();
  await listen(port);
  vi.advanceTimersToNextTimer();
  await until(() =>
    expect(lines.at(-1)?.message).toBe("Connected to the server."),
  );
  expect(lines.map((line) => line.message)).toEqual([
    "Waiting for the server…",
    "Connected to the server.",
  ]);
  expect(lines.every((line) => line.detail === undefined)).toBe(true);
}, 15_000);

test("stopping during backoff clears the reconnect timer", async () => {
  const stopping = new AbortController();
  const lines = startSpawner(await freePort(), undefined, stopping);
  await until(() => expect(lines).toHaveLength(1));
  await until(() => expect(vi.getTimerCount()).toBe(1));

  stopping.abort();

  expect(vi.getTimerCount()).toBe(0);
  vi.advanceTimersByTime(120_000);
  expect(lines).toHaveLength(1);
});

test("warns once, with the cause, when the server stays away", async () => {
  const lines = startSpawner(await freePort(), 500);
  await until(() => expect(lines).toHaveLength(1));
  await retryWhileOffline();
  expect(lines).toHaveLength(2);
  await retryWhileOffline();
  expect(lines).toHaveLength(2);
  expect(lines[1]?.detail).toMatchObject({ code: "ECONNREFUSED" });
}, 15_000);
