import { spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { readSetup, recordSetup } from "./project-setup.ts";

let home: string;

/** A machine's exec, run for real in a throwaway home folder. */
const link = {
  request: async (message: { command?: string }) => {
    const done = spawnSync("bash", ["-c", message.command ?? ""], {
      env: { ...process.env, HOME: home },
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
  home = await mkdtemp(join(tmpdir(), "felis-setup-"));
});
afterEach(async () => {
  await rm(home, { recursive: true, force: true });
});

test("a project never set up reads as none", async () => {
  expect(await readSetup(link, "p1")).toEqual({
    state: "none",
    detail: "",
    log: "",
  });
});

test("preparing, then a failure with what the tool said", async () => {
  await recordSetup(link, "p1", "preparing");
  expect(await readSetup(link, "p1")).toEqual({
    state: "preparing",
    detail: "",
    log: "",
  });
  await recordSetup(link, "p1", "failed", "npm ERR! \"quoted\" and 'single'");
  expect(await readSetup(link, "p1")).toEqual({
    state: "failed",
    detail: "npm ERR! \"quoted\" and 'single'",
    log: "",
  });
});

test("the end of the setup log comes with the state", async () => {
  await recordSetup(link, "p1", "preparing");
  await link.request({
    command:
      'printf "added 12 packages\\nrun done\\n" > "$HOME/.local/share/felis/toolchain-p1.log"',
  });
  expect(await readSetup(link, "p1")).toEqual({
    state: "preparing",
    detail: "",
    log: "added 12 packages\nrun done",
  });
});

test("a file with an unknown state reads as none", async () => {
  await link.request({
    command:
      'mkdir -p "$HOME/.local/share/felis" && echo nonsense > "$HOME/.local/share/felis/setup-p1.status"',
  });
  expect(await readSetup(link, "p1")).toEqual({
    state: "none",
    detail: "",
    log: "",
  });
});
