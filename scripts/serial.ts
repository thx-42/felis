// Runs a heavy command (full check, test suites) while holding a machine-wide
// lock, so agents working in different worktrees never run two at once on the
// 8 GB laptop. The lock lives in the shared git directory, which every
// worktree and every agent sandbox can write to.
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as sleep } from "node:timers/promises";

const HELD = "FELIS_SERIAL_HELD";
const POLL_MS = Math.max(10, Number(process.env.FELIS_SERIAL_POLL_MS) || 2_000);

function lockPath(): string {
  try {
    const common = execFileSync("git", ["rev-parse", "--git-common-dir"], {
      encoding: "utf8",
    }).trim();
    return join(resolve(common), "felis-heavy.sqlite");
  } catch {
    return join(tmpdir(), "felis-heavy.sqlite");
  }
}

// SQLite arbitrates competing writers and the OS releases the lock on exit.
// Never unlink the shared file: waiters must all lock the same inode.
async function acquire(db: DatabaseSync): Promise<void> {
  let announced = false;
  for (;;) {
    try {
      db.exec("BEGIN IMMEDIATE");
      return;
    } catch (error) {
      if (
        !(error instanceof Error && "errcode" in error && error.errcode === 5)
      )
        throw error;
      if (!announced) {
        process.stderr.write(
          "serial: another heavy command is running, waiting…\n",
        );
        announced = true;
      }
      await sleep(POLL_MS);
    }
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

function signalGroup(pid: number, signal: NodeJS.Signals | 0): boolean {
  try {
    return process.kill(-pid, signal);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ESRCH") return false;
    throw error;
  }
}

async function run(command: string, args: string[]): Promise<number> {
  const grouped = process.platform !== "win32";
  const child = spawn(command, args, {
    stdio: "inherit",
    // A single argument is a shell line, so `a && b` runs under one lock.
    shell: args.length === 0,
    detached: grouped,
    env: cleanEnv(),
  });
  const pid = child.pid;
  let interrupted = false;
  function forward(signal: NodeJS.Signals) {
    interrupted = true;
    if (grouped && pid !== undefined) signalGroup(pid, signal);
    else child.kill(signal);
  }
  process.on("SIGINT", forward);
  process.on("SIGTERM", forward);
  try {
    await once(child, "exit");
    // The shell can exit before pnpm, Vitest or their workers finish cleanup.
    if (interrupted && grouped && pid !== undefined) {
      while (signalGroup(pid, 0)) await sleep(50);
    }
    return interrupted ? 1 : (child.exitCode ?? 1);
  } finally {
    process.off("SIGINT", forward);
    process.off("SIGTERM", forward);
  }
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
  const lock = new DatabaseSync(lockPath());
  try {
    await acquire(lock);
    process.exitCode = await run(command, args);
  } finally {
    lock.close();
  }
}
