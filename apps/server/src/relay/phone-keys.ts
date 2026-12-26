import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { phoneKey, session } from "../db/schema.ts";

export const phoneKeyBytes = 32;
/** The QR code's 5 minutes, then the sign-in's 10. */
const shownMs = 15 * 60_000;
const maxShown = 100;

/**
 * The access keys. A QR code shows one that is worth something while its phone
 * is being linked; the phone then gets its own, never shown, for as long as its
 * session: ending the session, wherever that is done, deletes the key with it.
 * Only their hashes are kept.
 */
export function createPhoneKeys(db: Database) {
  /** In memory, like the QR codes: a restart only means showing a new one. */
  const shown = new Map<string, number>();

  const isShown = (hash: string) => (shown.get(hash) ?? 0) > Date.now();

  function isLive(hash: string): boolean {
    if (isShown(hash)) return true;
    const kept = db
      .select({ hash: phoneKey.hash })
      .from(phoneKey)
      .innerJoin(session, eq(session.id, phoneKey.sessionId))
      .where(and(eq(phoneKey.hash, hash), gt(session.expiresAt, new Date())))
      .get();
    return kept !== undefined;
  }

  return {
    isLive,
    /** A new key, to show in a QR code. */
    show(): Buffer {
      for (const [hash, until] of shown) {
        if (until <= Date.now()) shown.delete(hash);
      }
      const oldest = shown.keys().next().value;
      if (shown.size >= maxShown && oldest !== undefined) shown.delete(oldest);
      const key = randomBytes(phoneKeyBytes);
      shown.set(hashOf(key), Date.now() + shownMs);
      return key;
    },
    /**
     * The phone's own key, for the session it just got. The QR code's is over:
     * a picture of it opens nothing.
     */
    exchange(shownHash: string, sessionToken: string): Buffer | undefined {
      if (!isShown(shownHash)) return undefined;
      const opened = db
        .select({ id: session.id })
        .from(session)
        .where(eq(session.token, sessionToken))
        .get();
      if (opened === undefined) return undefined;
      const key = randomBytes(phoneKeyBytes);
      db.insert(phoneKey)
        .values({ hash: hashOf(key), sessionId: opened.id })
        .run();
      shown.delete(shownHash);
      return key;
    },
  };
}

export function hashOf(key: Buffer): string {
  return createHash("sha256").update(key).digest("hex");
}

export type PhoneKeys = ReturnType<typeof createPhoneKeys>;
