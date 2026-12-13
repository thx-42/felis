import { generateKeyPairSync, sign } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { sha256Of, signedByUs } from "./verify.ts";

let dir: string;
const ours = generateKeyPairSync("ed25519");
const theirs = generateKeyPairSync("ed25519");
const pem = ours.publicKey.export({ type: "spki", format: "pem" }).toString();

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "felis-update-"));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

/** What the release does: sign the archive's SHA-256 with a key. */
async function signed(path: string, key = ours.privateKey) {
  return sign(null, await sha256Of(path), key).toString("base64");
}

test("only an archive signed by our key, unchanged, passes", async () => {
  const archive = join(dir, "felis-mac-arm64.zip");
  await writeFile(archive, "the 1.4.1 app");
  const signature = await signed(archive);
  expect(await signedByUs(archive, signature, pem)).toBe(true);
  expect(
    await signedByUs(archive, await signed(archive, theirs.privateKey), pem),
  ).toBe(false);
  await writeFile(archive, "the 1.4.1 app, changed on the way");
  expect(await signedByUs(archive, signature, pem)).toBe(false);
  expect(await signedByUs(archive, "not a signature", pem)).toBe(false);
});
