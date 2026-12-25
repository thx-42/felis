import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  type ScryptOptions,
  scrypt,
} from "node:crypto";
import { open } from "node:fs/promises";
import { Transform } from "node:stream";
import { AppError } from "../../errors.ts";

/** magic (8) + salt (16) + iv (12), then the data, then the tag (16). */
const magic = Buffer.from("FELISBK1");
const saltBytes = 16;
const ivBytes = 12;
export const tagBytes = 16;
export const headerBytes = magic.length + saltBytes + ivBytes;

const cost: ScryptOptions = {
  N: 2 ** 17,
  r: 8,
  p: 1,
  maxmem: 256 * 1024 * 1024,
};

function deriveKey(passphrase: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(passphrase.normalize("NFKC"), salt, 32, cost, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });
}

export type Seal = { key: Buffer; header: Buffer };

/** The key is derived at once, so that the passphrase is not kept. */
export async function createSeal(passphrase: string): Promise<Seal> {
  const salt = randomBytes(saltBytes);
  const header = Buffer.concat([magic, salt, randomBytes(ivBytes)]);
  return { key: await deriveKey(passphrase, salt), header };
}

const ivOf = (header: Buffer) => header.subarray(magic.length + saltBytes);

export function sealing({ key, header }: Seal): Transform {
  const cipher = createCipheriv("aes-256-gcm", key, ivOf(header));
  cipher.setAAD(header);
  let started = false;
  return new Transform({
    transform(chunk: Buffer, _encoding, done) {
      if (!started) this.push(header);
      started = true;
      done(null, cipher.update(chunk));
    },
    flush(done) {
      this.push(cipher.final());
      this.push(cipher.getAuthTag());
      done();
    },
  });
}

/** Reads the two ends of an export; the content is trusted once it ends. */
export async function opening(
  file: string,
  passphrase: string,
): Promise<{ decipher: Transform; start: number; end: number }> {
  const handle = await open(file, "r");
  try {
    const { size } = await handle.stat();
    const header = Buffer.alloc(headerBytes);
    const tag = Buffer.alloc(tagBytes);
    if (size > headerBytes + tagBytes) {
      await handle.read(header, 0, headerBytes, 0);
      await handle.read(tag, 0, tagBytes, size - tagBytes);
    }
    if (!header.subarray(0, magic.length).equals(magic)) {
      throw new AppError("BACKUP_UNKNOWN_FILE", "api:errors.backupUnknownFile");
    }
    const salt = header.subarray(magic.length, magic.length + saltBytes);
    const key = await deriveKey(passphrase, salt);
    const decipher = createDecipheriv("aes-256-gcm", key, ivOf(header));
    decipher.setAAD(header);
    decipher.setAuthTag(tag);
    return { decipher, start: headerBytes, end: size - tagBytes - 1 };
  } finally {
    await handle.close();
  }
}
