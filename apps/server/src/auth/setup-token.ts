import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { setupToken } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import type { Transaction } from "./registration.ts";

export type TokenPurpose = "setup" | "recovery";

const lifetimeMs: Record<TokenPurpose, number> = {
  setup: 24 * 60 * 60 * 1000,
  recovery: 30 * 60 * 1000,
};

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("base64url");
}

/** Replaces any earlier token of the same purpose. Only the hash is stored. */
export function issueToken(db: Database, purpose: TokenPurpose): string {
  const token = randomBytes(32).toString("base64url");
  db.transaction((tx) => {
    tx.delete(setupToken).where(eq(setupToken.purpose, purpose)).run();
    tx.insert(setupToken)
      .values({
        tokenHash: hashToken(token),
        purpose,
        expiresAt: new Date(Date.now() + lifetimeMs[purpose]),
      })
      .run();
  });
  return token;
}

export function assertTokenUsable(
  db: Database | Transaction,
  tokenHash: string,
  purpose: TokenPurpose,
): void {
  const row = db
    .select()
    .from(setupToken)
    .where(
      and(
        eq(setupToken.tokenHash, tokenHash),
        eq(setupToken.purpose, purpose),
        gt(setupToken.expiresAt, new Date()),
        isNull(setupToken.usedAt),
      ),
    )
    .get();
  if (!row) {
    throw new AppError("INVALID_TOKEN", "api:errors.invalidLink");
  }
}
