import { execFileSync } from "node:child_process";
import { generateKeyPairSync, sign } from "node:crypto";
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
  computerImage,
  installRuntime,
  loadRuntimeImages,
  removeOtherRuntimes,
  saveRuntimeImages,
  serverEntry,
} from "./local-runtime.ts";
import { sha256Of } from "./update/verify.ts";

const ours = generateKeyPairSync("ed25519");
const theirs = generateKeyPairSync("ed25519");
const publicKey = ours.publicKey
  .export({ type: "spki", format: "pem" })
  .toString();
let dir: string;
let server: Server;
let base: string;
const files = new Map<string, Buffer>();
let served = 0;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "felis-runtime-"));
  // A real archive shaped like the release's: the server's entry inside.
  const source = join(dir, "source");
  await mkdir(join(source, "apps", "server", "src"), { recursive: true });
  await writeFile(serverEntry(source), "// felis");
  const archive = join(dir, "server.tar.gz");
  execFileSync("tar", ["-czf", archive, "-C", source, "."]);
  files.set("/server.tar.gz", await readFile(archive));
  files.set(
    "/ours.sig",
    Buffer.from(
      sign(null, await sha256Of(archive), ours.privateKey).toString("base64"),
    ),
  );
  files.set(
    "/theirs.sig",
    Buffer.from(
      sign(null, await sha256Of(archive), theirs.privateKey).toString("base64"),
    ),
  );
  served = 0;
  server = createServer((request, response) => {
    const body = files.get(request.url ?? "");
    if (body === undefined) return void response.writeHead(404).end();
    if (request.url === "/server.tar.gz") served += 1;
    response.writeHead(200, { "content-length": body.length }).end(body);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  server.close();
  await rm(dir, { recursive: true, force: true });
});

const source = (signature: string) => ({
  archiveUrl: `${base}/server.tar.gz`,
  signatureUrl: `${base}/${signature}`,
  publicKey,
});

test("the server is fetched once, checked, and others are kept until it works", async () => {
  const runtimes = join(dir, "runtimes");
  await mkdir(join(runtimes, "1.2.0"), { recursive: true });
  const seen: number[] = [];
  const root = await installRuntime(
    runtimes,
    "1.3.0",
    source("ours.sig"),
    (done) => seen.push(done),
  );
  expect(await readFile(serverEntry(root), "utf8")).toBe("// felis");
  expect(seen.at(-1)).toBe(files.get("/server.tar.gz")?.length);
  // An update fetches the next one ahead: the one at work stays until then.
  expect(await readdir(runtimes)).toEqual(["1.2.0", "1.3.0"]);
  await removeOtherRuntimes(runtimes, "1.3.0");
  expect(await readdir(runtimes)).toEqual(["1.3.0"]);
  await installRuntime(runtimes, "1.3.0", source("ours.sig"), () => undefined);
  expect(served).toBe(1);
});

test("an archive signed by another key is refused and nothing is kept", async () => {
  const runtimes = join(dir, "runtimes");
  await expect(
    installRuntime(runtimes, "1.3.0", source("theirs.sig"), () => undefined),
  ).rejects.toThrow("not signed by felis");
  expect(await readdir(runtimes)).toEqual([]);
});

test("a signed digest pins the computer image, with a fallback only in development", async () => {
  const images = {
    felis: `sha256:${"a".repeat(64)}`,
    computer: `sha256:${"b".repeat(64)}`,
  };
  const root = join(dir, "runtime");
  await mkdir(root, { recursive: true });
  await saveRuntimeImages(root, images);
  expect(await loadRuntimeImages(root)).toEqual(images);
  expect(computerImage(images)).toBe(
    `ghcr.io/thx-42/felis-computer@${images.computer}`,
  );
  expect(computerImage(undefined, "ghcr.io/thx-42/felis-computer:latest")).toBe(
    "ghcr.io/thx-42/felis-computer:latest",
  );
  expect(() => computerImage(undefined)).toThrow("signed manifest");
});
