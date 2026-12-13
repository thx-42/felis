import { randomBytes } from "node:crypto";
import type { RecoveryRequest, SetupRequest } from "@felis/shared";
import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { setupToken, user } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { resetSecondFactor, storePassword } from "./password-account.ts";
import {
  createRegistrant,
  type Registrant,
  rejectRegistration,
  type Transaction,
} from "./registration.ts";
import { hasPasskey } from "./second-factor.ts";
import {
  assertTokenUsable,
  hashToken,
  type TokenPurpose,
} from "./setup-token.ts";

const pendingLifetimeMs = 10 * 60 * 1000;

type Pending = {
  purpose: TokenPurpose;
  tokenHash: string;
  registrant: Registrant;
  expiresAt: number;
};

/** The instance is installed once an account exists. */
export function isInstalled(db: Database | Transaction): boolean {
  return db.select({ id: user.id }).from(user).get() !== undefined;
}

function assertNotInstalled(db: Database | Transaction): void {
  if (isInstalled(db)) rejectRegistration();
}

function soleAccount(db: Database): Registrant {
  const account = db.select().from(user).get();
  if (!account) {
    throw new AppError("NO_ACCOUNT", "api:errors.noAccount");
  }
  return {
    userId: account.id,
    handle: account.handle,
    displayName: account.name,
  };
}

function commitPassword(
  db: Database,
  pending: Pending,
  passwordHash: string,
): void {
  const { purpose, tokenHash, registrant } = pending;
  if (purpose === "setup") {
    createRegistrant(
      db,
      registrant,
      (tx) => {
        assertNotInstalled(tx);
        assertTokenUsable(tx, tokenHash, purpose);
      },
      (tx) => storePassword(tx, registrant.userId, passwordHash),
    );
    return;
  }
  db.transaction(
    (tx) => {
      assertTokenUsable(tx, tokenHash, purpose);
      tx.update(setupToken)
        .set({ usedAt: new Date() })
        .where(eq(setupToken.tokenHash, tokenHash))
        .run();
      storePassword(tx, registrant.userId, passwordHash);
      resetSecondFactor(tx, registrant.userId);
    },
    { behavior: "immediate" },
  );
}

/**
 * Exchanges an installation or recovery token for a short-lived registration
 * context, so that the token itself never appears in a request URL.
 */
export function createSetup(db: Database) {
  const pendings = new Map<string, Pending>();

  function open(entry: Omit<Pending, "expiresAt">): string {
    const now = Date.now();
    for (const [key, value] of pendings) {
      if (value.expiresAt <= now) pendings.delete(key);
    }
    const context = randomBytes(24).toString("base64url");
    pendings.set(context, { ...entry, expiresAt: now + pendingLifetimeMs });
    return context;
  }

  function find(context: string | null): Pending {
    const pending = context ? pendings.get(context) : undefined;
    if (!pending || pending.expiresAt <= Date.now()) rejectRegistration();
    return pending;
  }

  return {
    isInstalled: () => isInstalled(db),
    /** Whether the account has a passkey, to offer it as a second factor. */
    hasPasskey: (userId: string) => hasPasskey(db, userId),
    /** The account signing in by password, if this handle is a person's. */
    userIdOf(name: string): string | undefined {
      return db
        .select({ id: user.id })
        .from(user)
        .where(eq(user.handle, name))
        .get()?.id;
    },
    start({ token, handle, displayName }: SetupRequest): string {
      assertNotInstalled(db);
      const tokenHash = hashToken(token);
      assertTokenUsable(db, tokenHash, "setup");
      const registrant = { userId: newId(), handle, displayName };
      return open({ purpose: "setup", tokenHash, registrant });
    },
    /** Ends the installation, or the recovery, with the new password. */
    registerPassword(context: string, passwordHash: string): Registrant {
      const pending = find(context);
      commitPassword(db, pending, passwordHash);
      pendings.delete(context);
      return pending.registrant;
    },
    startRecovery({ token }: RecoveryRequest): string {
      const tokenHash = hashToken(token);
      assertTokenUsable(db, tokenHash, "recovery");
      const registrant = soleAccount(db);
      return open({ purpose: "recovery", tokenHash, registrant });
    },
  };
}

export type Setup = ReturnType<typeof createSetup>;
