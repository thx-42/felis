import {
  createHash,
  createPrivateKey,
  createPublicKey,
  hkdfSync,
  sign,
  webcrypto,
} from "node:crypto";
import { join } from "node:path";
import { X509CertificateGenerator } from "@peculiar/x509";
import { loadOrCreateKeyFile } from "../key-file.ts";

/** What comes before the 32 bytes of an Ed25519 private key (RFC 8410). */
const pkcs8Prefix = Buffer.from("302e020100300506032b657004220420", "hex");
const certificateYears = 20;

function derive(root: Buffer, purpose: string) {
  return Buffer.from(
    hkdfSync("sha256", root, "", `felis relay ${purpose}`, 32),
  );
}

/** Self-signed: the phone knows the key's hash and looks at nothing else. */
async function certificateOf(
  pkcs8: Uint8Array<ArrayBuffer>,
  spki: Uint8Array<ArrayBuffer>,
): Promise<string> {
  const name = "Ed25519";
  const { subtle } = webcrypto;
  const now = Date.now();
  const certificate = await X509CertificateGenerator.createSelfSigned(
    {
      name: "CN=felis",
      notBefore: new Date(now - 86_400_000),
      notAfter: new Date(now + certificateYears * 365 * 86_400_000),
      signingAlgorithm: { name },
      keys: {
        privateKey: await subtle.importKey("pkcs8", pkcs8, name, false, [
          "sign",
        ]),
        publicKey: await subtle.importKey("spki", spki, name, true, ["verify"]),
      },
    },
    webcrypto,
  );
  return certificate.toString("pem");
}

/**
 * Who this instance is on a relay, all from one key file: the relay and the
 * phones know it by the hash of its public key, and only the phones it linked
 * hold the access key.
 */
export async function loadRelayIdentity(dataDir: string) {
  const root = await loadOrCreateKeyFile(join(dataDir, "relay.key"));
  const pkcs8 = Buffer.concat([pkcs8Prefix, derive(root, "identity")]);
  const privateKey = createPrivateKey({
    key: pkcs8,
    format: "der",
    type: "pkcs8",
  });
  const spki = Buffer.from(
    createPublicKey(privateKey).export({ format: "der", type: "spki" }),
  );
  return {
    id: createHash("sha256").update(spki).digest("base64url"),
    accessKey: derive(root, "access"),
    tls: {
      key: privateKey.export({ format: "pem", type: "pkcs8" }),
      cert: await certificateOf(pkcs8, spki),
    },
    /** Proves the id to the relay at `host`, and to no other. */
    prove(host: string, challenge: Buffer): string {
      const message = Buffer.concat([
        Buffer.from(`felis-relay/1\n${host}\n`),
        challenge,
      ]);
      return JSON.stringify({
        key: spki.subarray(-32).toString("base64url"),
        signature: sign(null, message, privateKey).toString("base64url"),
      });
    },
  };
}

export type RelayIdentity = Awaited<ReturnType<typeof loadRelayIdentity>>;
