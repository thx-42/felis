import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pino from "pino";
import { afterEach, expect, test } from "vitest";
import { type CodexPool, createCodexPool } from "./pool.ts";

let root: string | undefined;
let pool: CodexPool | undefined;

afterEach(async () => {
  await pool?.stopAll();
  if (root) await rm(root, { recursive: true, force: true });
  pool = undefined;
  root = undefined;
});

const fake = createRequire(import.meta.url).resolve("./fake-app-server.ts");

const slowScript = `
const fs = require("node:fs");
const path = require("node:path");
const home = process.env.CODEX_HOME;
const lock = path.join(home, "lock");
if (fs.existsSync(lock)) {
  fs.writeFileSync(path.join(home, "overlap"), "");
  process.exit(1);
}
fs.writeFileSync(lock, String(process.pid));
process.on("SIGTERM", () => {
  setTimeout(() => {
    fs.rmSync(lock, { force: true });
    process.exit(0);
  }, 100);
});
const readline = require("node:readline");
readline.createInterface({ input: process.stdin }).on("line", (line) => {
  const message = JSON.parse(line);
  if (message.method === "initialize") {
    process.stdout.write(JSON.stringify({
      id: message.id,
      result: { userAgent: "slow", codexHome: home, platformOs: "test" },
    }) + "\\n");
  }
});
`;

test("stopAll ends every app-server process", async () => {
  root = await mkdtemp(join(tmpdir(), "felis-codex-pool-"));
  pool = createCodexPool({
    dataDir: root,
    logger: pino({ level: "silent" }),
    command: [process.execPath, fake],
  });
  const link = await pool.acquire("p1");
  expect(pool.running("p1")).toBe(true);
  await pool.stopAll();
  await link.closed;
  expect(pool.running("p1")).toBe(false);
});

test("stop lets a new acquire wait until the old process exited", async () => {
  root = await mkdtemp(join(tmpdir(), "felis-codex-pool-"));
  pool = createCodexPool({
    dataDir: root,
    logger: pino({ level: "silent" }),
    command: [process.execPath, "-e", slowScript],
  });
  const first = await pool.acquire("p1");
  first.release();
  const stopping = pool.stop("p1");
  expect(pool.running("p1")).toBe(false);
  const second = await pool.acquire("p1");
  await stopping;
  expect(
    existsSync(join(root, "subscriptions", "p1", "codex", "overlap")),
  ).toBe(false);
  second.release();
  await pool.stopAll();
}, 30_000);
