import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pino from "pino";
import { afterEach, expect, test } from "vitest";
import { listCodexModels, logout, readAccount, readQuotas } from "./account.ts";
import { type CodexPool, createCodexPool } from "./pool.ts";
import type { RpcConnection } from "./rpc.ts";

let root: string | undefined;
let pool: CodexPool | undefined;

afterEach(async () => {
  await pool?.stopAll();
  if (root) await rm(root, { recursive: true, force: true });
  pool = undefined;
  root = undefined;
});

const fake = createRequire(import.meta.url).resolve("./fake-app-server.ts");

async function setUp(): Promise<string> {
  root = await mkdtemp(join(tmpdir(), "felis-codex-account-"));
  pool = createCodexPool({
    dataDir: root,
    logger: pino({ level: "silent" }),
    command: [process.execPath, fake],
  });
  return join(root, "subscriptions", "p1", "codex");
}

function needPool(): CodexPool {
  if (!pool) throw new Error("le pool de test n’est pas prêt");
  return pool;
}

async function withLink<T>(
  read: (rpc: RpcConnection) => Promise<T>,
): Promise<T> {
  const link = await needPool().acquire("p1");
  try {
    return await read(link.rpc);
  } finally {
    link.release();
  }
}

async function until<T>(check: () => T | undefined): Promise<T> {
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline) {
    const value = check();
    if (value !== undefined) return value;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("condition non atteinte après 3 s");
}

test("device login, account, quotas, models and logout", async () => {
  await setUp();
  expect(await withLink(readAccount)).toBeNull();

  const login = await needPool().login("p1");
  expect(login).toEqual({
    verificationUrl: "https://auth.openai.com/codex/device",
    userCode: "K7QF-2M9D",
  });
  expect(needPool().loginState("p1")).toMatchObject({ state: "pending" });
  expect(await needPool().login("p1")).toEqual(login);

  await until(() =>
    needPool().loginState("p1") === undefined ? true : undefined,
  );
  expect(await withLink(readAccount)).toEqual({
    email: "teo@example.test",
    plan: "plus",
  });

  const quotas = await withLink(readQuotas);
  expect(quotas?.primary).toEqual({
    usedPercent: 62,
    windowMinutes: 300,
    resetsAt: new Date(1796400000 * 1000).toISOString(),
  });
  expect(await withLink(listCodexModels)).toEqual(["gpt-6.2-sol"]);

  await withLink(logout);
  expect(await withLink(readAccount)).toBeNull();
}, 30_000);

test("reports a refused device login", async () => {
  const home = await setUp();
  await mkdir(home, { recursive: true });
  await writeFile(join(home, "fake-login-fails"), "");
  await needPool().login("p1");

  const state = await until(() => {
    const current = needPool().loginState("p1");
    return current?.state === "error" ? current : undefined;
  });
  expect(state).toEqual({ state: "error", message: "refused" });
}, 30_000);

test("a login whose app-server stopped asks a new code", async () => {
  const home = await setUp();
  await mkdir(home, { recursive: true });
  await writeFile(join(home, "fake-login-hangs"), "");
  await needPool().login("p1");
  expect(needPool().loginState("p1")).toMatchObject({ state: "pending" });

  await needPool().stopAll();
  await until(() => (needPool().running("p1") ? undefined : true));
  await until(() =>
    needPool().loginState("p1") === undefined ? true : undefined,
  );
  await needPool().login("p1");
  const starts = (await readFile(join(home, "fake-log.jsonl"), "utf8"))
    .split("\n")
    .filter((line) => line.includes("account/login/start"));
  expect(starts).toHaveLength(2);
}, 30_000);
