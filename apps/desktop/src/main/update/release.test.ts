import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, test } from "vitest";
import { latestUpdate } from "./release.ts";

const ours = generateKeyPairSync("ed25519");
const pem = ours.publicKey.export({ type: "spki", format: "pem" }).toString();
const digest = `sha256:${"a".repeat(64)}`;
const computerDigest = `sha256:${"b".repeat(64)}`;
let github: Server;

afterEach(() => {
  github.close();
});

/** GitHub's latest release, whose signed manifest says that version. */
async function release(version: string, key = ours.privateKey) {
  const manifest = JSON.stringify({
    version,
    images: { felis: digest, computer: computerDigest },
    linuxX64: digest,
    highlights: [{ icon: "chat", text: { fr: "Dictée plus rapide" } }],
  });
  const signature = sign(
    null,
    createHash("sha256").update(manifest).digest(),
    key,
  ).toString("base64");
  const names = [
    "felis-linux-x64.AppImage",
    "felis-mac-arm64.zip",
    "felis-server-mac-arm64.tar.gz",
    "felis-update.json",
  ];
  github = createServer((request, response) => {
    if (request.url === "/felis-update.json")
      return void response.end(manifest);
    if (request.url === "/felis-update.json.sig") {
      return void response.end(`${signature}\n`);
    }
    const at = `http://${request.headers.host}`;
    const assets = names.map((name) => ({
      name,
      browser_download_url: `${at}/${name}`,
    }));
    response.end(JSON.stringify({ tag_name: "v1.4.1", assets }));
  });
  await new Promise<void>((done) => github.listen(0, "127.0.0.1", done));
  return `http://127.0.0.1:${(github.address() as AddressInfo).port}`;
}

test("a later release gives this Mac's app and server, and what it brings", async () => {
  const at = await release("1.4.1");
  expect(
    await latestUpdate("1.4.0", "arm64", pem, { url: `${at}/latest` }),
  ).toEqual({
    version: "1.4.1",
    highlights: [{ icon: "chat", text: { fr: "Dictée plus rapide" } }],
    images: { felis: digest, computer: computerDigest },
    appUrl: `${at}/felis-mac-arm64.zip`,
    serverUrl: `${at}/felis-server-mac-arm64.tar.gz`,
  });
  expect(
    await latestUpdate("1.4.1", "arm64", pem, { url: `${at}/latest` }),
  ).toBeUndefined();
  // Nothing was built for that Mac.
  expect(
    await latestUpdate("1.4.0", "x64", pem, { url: `${at}/latest` }),
  ).toBeUndefined();
});

test("an old release under a new name is no update", async () => {
  const at = await release("1.3.0");
  expect(
    await latestUpdate("1.4.0", "arm64", pem, { url: `${at}/latest` }),
  ).toBeUndefined();
});

test("a manifest signed by another key is refused", async () => {
  const at = await release("1.4.1", generateKeyPairSync("ed25519").privateKey);
  await expect(
    latestUpdate("1.4.0", "arm64", pem, { url: `${at}/latest` }),
  ).rejects.toThrow("not signed by felis");
});

test("Linux uses the AppImage digest in the signed manifest without a server archive", async () => {
  const url = await release("1.4.1");
  const next = await latestUpdate("1.4.0", "x64", pem, { url, linux: true });
  expect(next?.appUrl).toBe(`${url}/felis-linux-x64.AppImage`);
  expect(next?.linuxX64).toBe(digest);
  expect(next?.serverUrl).toBeUndefined();
});
