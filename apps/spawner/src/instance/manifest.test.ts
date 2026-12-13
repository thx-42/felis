import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { expect, test } from "vitest";
import { laterManifest } from "./manifest.ts";

const ours = generateKeyPairSync("ed25519");
const pem = ours.publicKey.export({ type: "spki", format: "pem" }).toString();
const digest = `sha256:${"a".repeat(64)}`;

function release(version: string, key = ours.privateKey) {
  const manifest = JSON.stringify({
    version,
    images: { felis: digest, computer: digest },
    highlights: [],
  });
  const hash = createHash("sha256").update(manifest).digest();
  return { manifest, signature: sign(null, hash, key).toString("base64") };
}

test("only a later version signed by our key is accepted", () => {
  expect(laterManifest(release("1.4.0"), pem, "1.3.0").version).toBe("1.4.0");
  for (const version of ["1.3.0", "1.2.9"]) {
    expect(() => laterManifest(release(version), pem, "1.3.0")).toThrow(
      "not later",
    );
  }
});

test("another key, or a manifest changed after signing, is refused", () => {
  const theirs = generateKeyPairSync("ed25519").privateKey;
  expect(() => laterManifest(release("1.4.0", theirs), pem, "1.3.0")).toThrow(
    "not signed",
  );
  const { signature } = release("1.4.0");
  const { manifest } = release("1.5.0");
  expect(() => laterManifest({ manifest, signature }, pem, "1.3.0")).toThrow(
    "not signed",
  );
});
