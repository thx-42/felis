import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  installModel,
  modelDir,
  modelInstalled,
  removeModel,
} from "./voice-model.ts";

let dir: string;
let server: Server;
let url: string;
let sha256: string;
const folder = "tiny-model";

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "felis-voice-"));
  // A real .tar.bz2 shaped like sherpa-onnx's, with its examples to drop.
  const source = join(dir, "source", folder);
  await mkdir(join(source, "test_wavs"), { recursive: true });
  await writeFile(join(source, "tokens.txt"), "a 0\n");
  await writeFile(join(source, "test_wavs", "fr.wav"), "x");
  const archive = join(dir, "model.tar.bz2");
  execFileSync("tar", ["-cjf", archive, "-C", join(dir, "source"), folder]);
  const bytes = await readFile(archive);
  sha256 = createHash("sha256").update(bytes).digest("hex");
  server = createServer((_request, response) => response.end(bytes));
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/model`;
});

afterEach(async () => {
  server.close();
  await rm(dir, { recursive: true, force: true });
});

test("the model is unpacked only when its fingerprint matches", async () => {
  const voice = join(dir, "voice");
  const seen: number[] = [];
  await installModel(
    voice,
    "canary-180m",
    (done) => seen.push(done),
    new AbortController().signal,
    { url, sha256, folder, marker: "tokens.txt" },
  );
  expect(await modelInstalled(voice, "canary-180m")).toBe(true);
  expect(await modelInstalled(voice, "parakeet-v3")).toBe(false);
  expect(await readdir(modelDir(voice, "canary-180m"))).toEqual(["tokens.txt"]);
  expect(seen.at(-1)).toBeGreaterThan(0);
  // Nothing left of the download.
  expect(await readdir(voice)).toEqual(["canary-180m"]);

  await removeModel(voice, "canary-180m");
  expect(await modelInstalled(voice, "canary-180m")).toBe(false);
});

test("another archive is refused and nothing is installed", async () => {
  const voice = join(dir, "voice");
  await expect(
    installModel(
      voice,
      "supertonic-3",
      () => undefined,
      new AbortController().signal,
      { url, sha256: "0".repeat(64), folder, marker: "tokens.txt" },
    ),
  ).rejects.toMatchObject({ reason: "checksum" });
  expect(await modelInstalled(voice, "supertonic-3", "tokens.txt")).toBe(false);
  expect(await readdir(voice)).toEqual([]);
});

test("an aborted install leaves no model and no temporary files", async () => {
  const voice = join(dir, "voice");
  const controller = new AbortController();
  await expect(
    installModel(
      voice,
      "canary-180m",
      () => controller.abort(),
      controller.signal,
      { url, sha256, folder, marker: "tokens.txt" },
    ),
  ).rejects.toMatchObject({ reason: "download" });
  expect(await modelInstalled(voice, "canary-180m")).toBe(false);
  expect(await readdir(voice)).toEqual([]);

  const already = new AbortController();
  already.abort();
  await expect(
    installModel(voice, "canary-180m", () => undefined, already.signal, {
      url,
      sha256,
      folder,
      marker: "tokens.txt",
    }),
  ).rejects.toMatchObject({ reason: "download" });
  expect(await modelInstalled(voice, "canary-180m")).toBe(false);
});
