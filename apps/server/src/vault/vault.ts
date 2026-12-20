import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { vaultSecret } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import type { SecretRegistry } from "../secret-registry.ts";
import { formatVaultRef, parseVaultRef } from "./refs.ts";

function secretLocation(workspaceId: string, name: string) {
  return and(
    eq(vaultSecret.workspaceId, workspaceId),
    eq(vaultSecret.name, name),
  );
}

function associatedData(workspaceId: string, name: string): Buffer {
  return Buffer.from(JSON.stringify([workspaceId, name]));
}

export type Sealed = { ciphertext: Buffer; iv: Buffer; tag: Buffer };

function seal(key: Buffer, aad: Buffer, value: string): Sealed {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(aad);
  const ciphertext = Buffer.concat([
    cipher.update(value, "utf8"),
    cipher.final(),
  ]);
  return { ciphertext, iv, tag: cipher.getAuthTag() };
}

function open(key: Buffer, aad: Buffer, sealed: Sealed): string {
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, sealed.iv, {
      authTagLength: 16,
    });
    decipher.setAAD(aad);
    decipher.setAuthTag(sealed.tag);
    return Buffer.concat([
      decipher.update(sealed.ciphertext),
      decipher.final(),
    ]).toString("utf8");
  } catch (cause) {
    throw new AppError(
      "SECRET_UNREADABLE",
      "common:errors.vault.secretUnreadable",
      { cause },
    );
  }
}

export function createVault({
  db,
  key,
  registry,
}: {
  db: Database;
  key: Buffer;
  registry: SecretRegistry;
}) {
  return {
    set(workspaceId: string, name: string, value: string): string {
      const ref = formatVaultRef(name);
      const encrypted = seal(key, associatedData(workspaceId, name), value);

      db.insert(vaultSecret)
        .values({
          id: newId(),
          workspaceId,
          name,
          createdAt: new Date(),
          ...encrypted,
        })
        .onConflictDoUpdate({
          target: [vaultSecret.workspaceId, vaultSecret.name],
          set: encrypted,
        })
        .run();
      registry.add(value);
      return ref;
    },
    resolve(workspaceId: string, ref: string): string {
      const name = parseVaultRef(ref);
      const row = db
        .select()
        .from(vaultSecret)
        .where(secretLocation(workspaceId, name))
        .get();
      if (!row) {
        throw new AppError(
          "SECRET_NOT_FOUND",
          "common:errors.vault.secretNotFound",
        );
      }
      const value = open(key, associatedData(workspaceId, name), row);
      registry.add(value);
      return value;
    },
    /** Encrypts a value kept elsewhere, bound to `place` (D-097). */
    seal(place: string[], value: string): Sealed {
      return seal(key, Buffer.from(JSON.stringify(place)), value);
    },
    /** Decrypts it; `secrets` are masked wherever they would show. */
    open(
      place: string[],
      sealed: Sealed,
      secrets: (value: string) => string[],
    ) {
      const value = open(key, Buffer.from(JSON.stringify(place)), sealed);
      for (const secret of secrets(value)) registry.add(secret);
      return value;
    },
    /** Hides every secret value already seen, for what is shown back (D-295). */
    mask(text: string): string {
      return registry.mask(text);
    },
    remove(workspaceId: string, name: string): void {
      formatVaultRef(name);
      db.delete(vaultSecret).where(secretLocation(workspaceId, name)).run();
    },
  };
}
