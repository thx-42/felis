import {
  chmod,
  mkdtemp,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  localFiles,
  portFree,
  portOf,
  prepareLocalFiles,
} from "./local-files.ts";

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "felis-local-files-"));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

test("the local instance's folders and log stay private", async () => {
  const files = localFiles(join(dir, "local"));
  await prepareLocalFiles(files);
  await writeFile(files.log, "old journal");
  await chmod(files.log, 0o644);
  await prepareLocalFiles(files);
  expect((await stat(files.dir)).mode & 0o777).toBe(0o700);
  expect((await stat(files.data)).mode & 0o777).toBe(0o700);
  expect((await stat(files.log)).mode & 0o777).toBe(0o600);
});

test("a busy port is detected and a new free port is saved when none is stored", async () => {
  const probe: Server = createServer();
  await new Promise<void>((done) => probe.listen(0, "127.0.0.1", done));
  const address = probe.address();
  if (address === null || typeof address === "string") {
    throw new Error("no port was given");
  }
  try {
    expect(await portFree(address.port)).toBe(false);
  } finally {
    await new Promise<void>((done) => probe.close(() => done()));
  }
  expect(await portFree(address.port)).toBe(true);

  const settings = join(dir, "local.json");
  const port = await portOf(settings);
  expect(await portFree(port)).toBe(true);
  expect(JSON.parse(await readFile(settings, "utf8"))).toEqual({ port });
});
