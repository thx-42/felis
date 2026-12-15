// Runs a heavy command (full check, test suites) while holding a machine-wide
// lock, so agents working in different worktrees never run two at once on the
// 8 GB laptop. The lock lives in the shared git directory, which every
// worktree and every agent sandbox can write to.
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const HELD = "FELIS_SERIAL_HELD";
const POLL_MS = 2_000;

function lockPath(): string {
  try {
    const common = execFileSync("git", ["rev-parse", "--git-common-dir"], {
      encoding: "utf8",
    }).trim();
    return join(resolve(common), "felis-heavy.lock");
  } catch {
    return join(tmpdir(), "felis-heavy.lock");
  }
}

function ownerOf(lock: string): number | undefined {
  try {
    const pid = Number(readFileSync(join(lock, "pid"), "utf8"));
    return Number.isInteger(pid) && pid > 0 ? pid : undefined;
  } catch {
    return undefined;
  }
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

async function acquire(lock: string): Promise<void> {
  let announced = false;
  for (;;) {
    try {
      mkdirSync(lock);
      writeFileSync(join(lock, "pid"), String(process.pid));
      return;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    const owner = ownerOf(lock);
    if (owner !== undefined && !isAlive(owner)) {
      rmSync(lock, { recursive: true, force: true });
      continue;
    }
    if (!announced) {
      process.stderr.write(
        `serial: another heavy command is running (pid ${owner ?? "?"}), waiting…\n`,
      );
      announced = true;
    }
    await sleep(POLL_MS);
  }
}

// A git hook exports GIT_DIR, GIT_INDEX_FILE… Tests that run git in a
// temporary folder would then write to this repository instead.
function cleanEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { [HELD]: "1" };
  for (const [key, value] of Object.entries(process.env)) {
    if (!key.startsWith("GIT_")) env[key] = value;
  }
  return env;
}

function run(command: string, args: string[]): Promise<number> {
  return new Promise((done, fail) => {
    const child = spawn(command, args, {
      stdio: "inherit",
      // A single argument is a shell line, so `a && b` runs under one lock.
      shell: args.length === 0,
      env: cleanEnv(),
    });
    for (const signal of ["SIGINT", "SIGTERM"] as const) {
      process.on(signal, () => child.kill(signal));
    }
    child.on("error", fail);
    child.on("exit", (code, signal) => done(code ?? (signal ? 1 : 0)));
  });
}

const [command, ...args] = process.argv.slice(2);
if (command === undefined) {
  throw new Error(
    'Usage: node scripts/serial.ts <command> [args…] | "<shell line>"',
  );
}
if (process.env[HELD] === "1") {
  process.exitCode = await run(command, args);
} else {
  const lock = lockPath();
  await acquire(lock);
  try {
    process.exitCode = await run(command, args);
  } finally {
    rmSync(lock, { recursive: true, force: true });
  }
}
