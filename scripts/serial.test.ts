import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, test } from "vitest";

const script = fileURLToPath(new URL("./serial.ts", import.meta.url));
let cwd: string;
const env: NodeJS.ProcessEnv = {
  ...process.env,
  FELIS_SERIAL_POLL_MS: "25",
};
delete env.FELIS_SERIAL_HELD;
for (const key of Object.keys(env)) {
  if (key.startsWith("GIT_")) delete env[key];
}

beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), "felis-serial-"));
  execFileSync("git", ["init", "-q"], { cwd, env });
});

afterEach(() => rmSync(cwd, { recursive: true, force: true }));

function start(...args: string[]) {
  const child = spawn(process.execPath, args, { cwd, env });
  const exit = once(child, "exit");
  return { child, exit };
}

test("serializes competing waiters after the lock holder crashes", async () => {
  const holder = start(
    "-e",
    `
    const db = new (require("node:sqlite").DatabaseSync)(".git/felis-heavy.sqlite");
    db.exec("BEGIN IMMEDIATE");
    process.stdout.write("ready");
    setTimeout(() => process.exit(1), 10000);
  `,
  );
  await once(holder.child.stdout, "data");
  const compete = async () => {
    const job = start(
      script,
      process.execPath,
      "-e",
      `
      const fs = require("node:fs");
      fs.mkdirSync("running");
      setTimeout(() => fs.rmdirSync("running"), 60);
    `,
    );
    const [message] = await once(job.child.stderr, "data");
    expect(String(message)).toContain("waiting");
    return job;
  };
  const jobs = await Promise.all([compete(), compete()]);
  holder.child.kill("SIGKILL");
  await holder.exit;
  for (const job of jobs) expect((await job.exit)[0]).toBe(0);
});

test.skipIf(process.platform === "win32")(
  "waits for shell descendants to finish on interruption",
  async () => {
    writeFileSync(
      join(cwd, "worker.cjs"),
      `
    const timer = setTimeout(() => process.exit(1), 10000);
    process.on("SIGTERM", () => {
      clearTimeout(timer);
      setTimeout(() => require("node:fs").writeFileSync("result", "stopped"), 50);
    });
    process.stdout.write("ready");
  `,
    );
    const job = start(script, "node worker.cjs && echo done");
    await once(job.child.stdout, "data");
    job.child.kill("SIGTERM");
    expect((await job.exit)[0]).toBe(1);
    expect(readFileSync(join(cwd, "result"), "utf8")).toBe("stopped");
  },
);
