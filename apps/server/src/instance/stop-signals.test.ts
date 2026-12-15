import pino from "pino";
import { expect, test } from "vitest";
import { serverShutdown } from "./stop-signals.ts";

test("server shutdown closes HTTP before services and database", async () => {
  const calls: string[] = [];
  const server = {
    close(callback: (error?: Error) => void): void {
      calls.push("server");
      setTimeout(() => callback(), 0);
    },
    closeIdleConnections(): void {
      calls.push("idle");
    },
  };
  const shutdown = serverShutdown({
    server,
    stops: [
      () => {
        calls.push("watchers");
      },
      async () => {
        calls.push("codex");
      },
    ],
    close: () => calls.push("db"),
  });
  await shutdown();
  expect(calls).toEqual(["server", "idle", "watchers", "codex", "db"]);
});

test("a failing stop step is logged and the database still closes", async () => {
  const calls: string[] = [];
  const server = {
    close(callback: (error?: Error) => void): void {
      callback();
    },
  };
  const shutdown = serverShutdown({
    server,
    stops: [
      () => {
        calls.push("watchers");
        throw new Error("boom");
      },
      async () => {
        calls.push("codex");
      },
    ],
    close: () => calls.push("db"),
    logger: pino({ level: "silent" }),
  });
  await shutdown();
  expect(calls).toEqual(["watchers", "codex", "db"]);
});
