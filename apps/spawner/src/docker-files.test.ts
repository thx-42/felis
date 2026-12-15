import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { writeFileScript } from "./docker-files.ts";

let directory: string | undefined;

afterEach(async () => {
  if (directory !== undefined) {
    await rm(directory, { recursive: true, force: true });
    directory = undefined;
  }
});

test("writing a file whose path starts with a dash works", async () => {
  directory = await mkdtemp(join(tmpdir(), "felis-write-"));
  execFileSync("sh", ["-c", writeFileScript, "sh", "-dir/file.txt"], {
    cwd: directory,
    input: "hello",
  });
  expect(await readFile(join(directory, "-dir/file.txt"), "utf8")).toBe(
    "hello",
  );
});
