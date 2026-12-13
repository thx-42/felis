import { createHash, createPublicKey, verify } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import {
  isNewer,
  type SignedManifest,
  type UpdateManifest,
  updateManifestSchema,
} from "@felis/shared";
import { DriverError } from "../docker-runtime.ts";

/** Our ed25519 public key, written into the published image only (D-237). */
export function releaseKey(
  path = process.env.FELIS_UPDATE_KEY_FILE,
): string | undefined {
  if (path === undefined || !existsSync(path)) return undefined;
  const pem = readFileSync(path, "utf8").trim();
  return pem === "" ? undefined : pem;
}

/**
 * The manifest, once its signature holds. The spawner checks it itself:
 * whoever took over the server must not choose what runs beside Docker.
 */
export function openManifest(
  { manifest, signature }: SignedManifest,
  publicKeyPem: string,
): UpdateManifest {
  const digest = createHash("sha256").update(manifest, "utf8").digest();
  const bytes = Buffer.from(signature.trim(), "base64");
  const ours =
    bytes.length === 64 &&
    verify(null, digest, createPublicKey(publicKeyPem), bytes);
  if (!ours) {
    throw new DriverError(
      "REFUSED",
      "The update is not signed by felis's release key: nothing was installed.",
    );
  }
  return updateManifestSchema.parse(JSON.parse(manifest));
}

/** An older release is signed too: its known flaws must not come back. */
export function laterManifest(
  release: SignedManifest,
  publicKeyPem: string,
  current: string,
): UpdateManifest {
  const manifest = openManifest(release, publicKeyPem);
  if (!isNewer(manifest.version, current)) {
    throw new DriverError(
      "REFUSED",
      `Version ${manifest.version} is not later than ${current}: nothing was installed.`,
    );
  }
  return manifest;
}
