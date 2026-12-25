import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { install } from "./cli.ts";
import { opencodeVersion } from "./release.ts";

let root: string;
let site: Server;
let from: string;
let archive: Buffer;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "felis-opencode-cli-"));
  await writeFile(join(root, "opencode"), "the program");
  execFileSync("tar", ["-czf", join(root, "a.tar.gz"), "-C", root, "opencode"]);
  archive = await readFile(join(root, "a.tar.gz"));
  site = createServer((_request, response) => response.end(archive));
  await new Promise<void>((done) => site.listen(0, "127.0.0.1", done));
  const address = site.address();
  from = `http://127.0.0.1:${typeof address === "object" ? address?.port : 0}`;
});

afterEach(async () => {
  site.closeAllConnections();
  await new Promise((done) => site.close(done));
  await rm(root, { recursive: true, force: true });
});

test("the pinned archive is unpacked, and nothing else is kept", async () => {
  const sha256 = createHash("sha256").update(archive).digest("hex");
  const to = join(root, "bin");
  const binary = await install(to, { file: "a.tar.gz", sha256 }, from);
  expect(await readFile(binary, "utf8")).toBe("the program");
  expect(await readdir(to)).toEqual([opencodeVersion]);
});

test("another archive than the pinned one is refused and erased", async () => {
  const to = join(root, "bin");
  await expect(
    install(to, { file: "a.tar.gz", sha256: "0".repeat(64) }, from),
  ).rejects.toMatchObject({ code: "OPENCODE_DOWNLOAD_FAILED" });
  expect(await readdir(to)).toEqual([]);
  expect(existsSync(join(to, opencodeVersion))).toBe(false);
});
