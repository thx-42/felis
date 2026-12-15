import { execFile } from "node:child_process";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import pino from "pino";
import { afterEach, expect, test } from "vitest";
import { z } from "zod";
import { writeCodexConfig } from "./config.ts";
import { startAppServer } from "./process.ts";

let home: string;

afterEach(async () => {
  await rm(home, { recursive: true, force: true });
});

const handlers = {
  onRequest: async () => null,
  onNotification: () => undefined,
};

test("starts the real app-server, answers, and stops its process group", async () => {
  home = await mkdtemp(join(tmpdir(), "felis-codex-"));
  const server = await startAppServer({
    codexHome: home,
    handlers,
    logger: pino({ level: "silent" }),
  });
  expect(await realpath(server.initialize.codexHome)).toBe(
    await realpath(home),
  );
  const account = await server.rpc.request(
    "account/read",
    { refreshToken: false },
    z.object({ account: z.null() }),
  );
  expect(account.account).toBeNull();
  await server.stop();
  expect(() => process.kill(server.pid, 0)).toThrow();
}, 30_000);

const hangScript = `
const readline = require("node:readline");
readline.createInterface({ input: process.stdin }).on("line", (line) => {
  const message = JSON.parse(line);
  if (message.method === "initialize") {
    process.stdout.write(JSON.stringify({
      id: message.id,
      result: { userAgent: "hang", codexHome: "/tmp", platformOs: "test" },
    }) + "\\n");
  }
});
`;

test("an unanswered request times out and stops the hung app-server", async () => {
  home = await mkdtemp(join(tmpdir(), "felis-codex-"));
  const server = await startAppServer({
    codexHome: home,
    handlers,
    logger: pino({ level: "silent" }),
    command: [process.execPath, "-e", hangScript],
  });
  await expect(
    server.rpc.request("never/answers", {}, z.unknown(), { timeoutMs: 50 }),
  ).rejects.toMatchObject({ code: "CODEX_TIMEOUT" });
  await server.exited;
  expect(() => process.kill(server.pid, 0)).toThrow();
}, 30_000);

test("an aborted request stops the app-server only once it stays hung", async () => {
  home = await mkdtemp(join(tmpdir(), "felis-codex-"));
  const server = await startAppServer({
    codexHome: home,
    handlers,
    logger: pino({ level: "silent" }),
    command: [process.execPath, "-e", hangScript],
  });
  const controller = new AbortController();
  const waiting = server.rpc.request("never/answers", {}, z.unknown(), {
    signal: controller.signal,
    timeoutMs: 200,
  });
  controller.abort();
  await expect(waiting).rejects.toMatchObject({ code: "CODEX_ABORTED" });
  expect(() => process.kill(server.pid, 0)).not.toThrow();
  await server.exited;
  expect(() => process.kill(server.pid, 0)).toThrow();
}, 30_000);

test("the written config turns off every tool acting on the server", async () => {
  home = await mkdtemp(join(tmpdir(), "felis-codex-"));
  await writeCodexConfig(home);
  const bin = createRequire(import.meta.url).resolve(
    "@openai/codex/bin/codex.js",
  );
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [bin, "features", "list"],
    { env: { PATH: process.env.PATH ?? "", HOME: home, CODEX_HOME: home } },
  );
  const values = new Map(
    stdout
      .split("\n")
      .map((line) => line.trim().split(/\s+/))
      .map((cells) => [cells[0], cells.at(-1)]),
  );
  for (const name of [
    "shell_tool",
    "view_image",
    "browser_use",
    "computer_use",
    "code_mode_host",
    "hooks",
    "plugins",
    "apps",
    "multi_agent",
    "in_app_browser",
  ]) {
    expect(values.get(name), name).toBe("false");
  }
}, 30_000);
