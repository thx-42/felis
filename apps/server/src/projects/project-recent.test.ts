import { spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { recentFiles } from "./project-recent.ts";

let dir: string;

function sh(command: string): void {
  spawnSync("bash", ["-c", command], { cwd: dir, encoding: "utf8" });
}

/** The machine's exec, for real, in the temporary repository. */
const link = {
  request: async (message: { command?: string }) => {
    const done = spawnSync("bash", ["-c", message.command ?? ""], {
      cwd: dir,
      encoding: "utf8",
    });
    return {
      exitCode: done.status ?? 1,
      stdout: done.stdout,
      stderr: done.stderr,
    };
  },
  // biome-ignore lint/suspicious/noExplicitAny: a test double for the spawner link
} as any;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "felis-recent-"));
  sh(
    "git init -q -b main && git config user.email t@t && git config user.name t",
  );
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

test("the files changed now come first, then those of the last commits", async () => {
  await writeFile(join(dir, "old.txt"), "1");
  await writeFile(join(dir, "gone.txt"), "1");
  sh("git add -A && git commit -qm un");
  sh("rm gone.txt");
  await writeFile(join(dir, "fresh.txt"), "2");
  expect(await recentFiles(link, "p")).toEqual(["fresh.txt", "old.txt"]);
});

test("a folder that is not a repository has nothing to offer", async () => {
  await rm(join(dir, ".git"), { recursive: true });
  expect(await recentFiles(link, "p")).toEqual([]);
});
