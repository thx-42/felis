import type { GatewayPairing } from "@felis/shared";
import { and, eq, isNull, or } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import {
  gatewayConnection,
  gatewayLink,
  gatewayPairing,
  member,
} from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { consumeMemberCode, findMemberCode } from "../people/member-codes.ts";
import {
  codeAlphabet,
  hashCode,
  normalizeCode,
  prefixAlphabet,
  randomChars,
} from "./code-text.ts";
import { connectionRow, selfMember } from "./store-helpers.ts";

const codeLifetimeMs = 10 * 60_000;
const attemptWindowMs = 5 * 60_000;
const maxAttemptsPerWindow = 10;
const maxTrackedKeys = 5_000;
const pairingAttempts = new Map<string, number[]>();

export function admitPairingAttempt(
  connectionId: string,
  externalUserId: string,
  now: number,
): boolean {
  const key = `${connectionId}:${externalUserId}`;
  const cutoff = now - attemptWindowMs;
  if (pairingAttempts.size >= maxTrackedKeys && !pairingAttempts.has(key)) {
    for (const [k, entries] of pairingAttempts) {
      while ((entries[0] ?? Infinity) < cutoff) entries.shift();
      if (entries.length === 0) pairingAttempts.delete(k);
    }
    if (pairingAttempts.size >= maxTrackedKeys) {
      const oldest = pairingAttempts.keys().next().value;
      if (oldest !== undefined) pairingAttempts.delete(oldest);
    }
  }
  const list = pairingAttempts.get(key) ?? [];
  while ((list[0] ?? Infinity) < cutoff) list.shift();
  if (list.length >= maxAttemptsPerWindow) return false;
  list.push(now);
  pairingAttempts.set(key, list);
  return true;
}
export type PairingResult =
  | { status: "linked"; memberId: string }
  | { status: "expired" }
  | { status: "none" };

/** A 10-minute single-use code to link the caller's external account. */
export function createPairingCode(
  db: Database,
  workspaceId: string,
  userId: string,
  connectionId: string,
): GatewayPairing {
  const self = selfMember(db, workspaceId, userId);
  const connection = connectionRow(db, workspaceId, connectionId);
  if (
    connection.ownerMemberId !== null &&
    connection.ownerMemberId !== self.id
  ) {
    throw new AppError("FORBIDDEN", "gateway:errors.forbidden");
  }
  if (
    connection.network === "discord" &&
    (connection.paused || connection.status !== "connected")
  ) {
    throw new AppError("INVALID_REQUEST", "gateway:errors.discordOffline");
  }
  const prefix = randomChars(3, prefixAlphabet);
  const suffix = randomChars(4, codeAlphabet);
  const code = `${prefix}-${suffix}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + codeLifetimeMs);
  db.transaction((tx) => {
    tx.update(gatewayPairing)
      .set({ consumedAt: now })
      .where(
        and(
          eq(gatewayPairing.connectionId, connectionId),
          eq(gatewayPairing.memberId, self.id),
          isNull(gatewayPairing.consumedAt),
        ),
      )
      .run();
    tx.insert(gatewayPairing)
      .values({
        id: newId(),
        connectionId,
        memberId: self.id,
        codeHash: hashCode(normalizeCode(code)),
        codePrefix: prefix,
        expiresAt,
        consumedAt: null,
        createdAt: now,
      })
      .run();
  });
  return { code, expiresAt: expiresAt.getTime(), connectionId };
}

function upsertLink(
  db: Pick<Database, "delete" | "insert">,
  input: {
    connectionId: string;
    memberId: string;
    externalUserId: string;
    externalLabel: string;
    now: Date;
  },
): void {
  db.delete(gatewayLink)
    .where(
      and(
        eq(gatewayLink.connectionId, input.connectionId),
        or(
          eq(gatewayLink.memberId, input.memberId),
          eq(gatewayLink.externalUserId, input.externalUserId),
        ),
      ),
    )
    .run();
  db.insert(gatewayLink)
    .values({
      id: newId(),
      connectionId: input.connectionId,
      memberId: input.memberId,
      externalUserId: input.externalUserId,
      externalLabel: input.externalLabel,
      linkedAt: input.now,
    })
    .run();
}

type Claimable = {
  memberId: string;
  expiresAt: Date;
  consume(tx: Pick<Database, "update">, now: Date): boolean;
};

/** A code made on this connection for oneself (D-285). */
function connectionCode(
  db: Database,
  connectionId: string,
  codeHash: string,
): Claimable | undefined {
  const found = db
    .select()
    .from(gatewayPairing)
    .where(
      and(
        eq(gatewayPairing.connectionId, connectionId),
        isNull(gatewayPairing.consumedAt),
        eq(gatewayPairing.codeHash, codeHash),
      ),
    )
    .get();
  if (!found) return undefined;
  return {
    memberId: found.memberId,
    expiresAt: found.expiresAt,
    consume: (tx, now) =>
      tx
        .update(gatewayPairing)
        .set({ consumedAt: now })
        .where(
          and(
            eq(gatewayPairing.id, found.id),
            isNull(gatewayPairing.consumedAt),
          ),
        )
        .run().changes === 1,
  };
}

/**
 * A person's code made in the members' page: good on any connection of the
 * workspace that is not someone's own (D-296).
 */
function personCode(
  db: Database,
  connectionId: string,
  text: string,
): Claimable | undefined {
  const connection = db
    .select()
    .from(gatewayConnection)
    .where(eq(gatewayConnection.id, connectionId))
    .get();
  if (!connection || connection.ownerMemberId !== null) return undefined;
  const found = findMemberCode(db, "link", text, connection.workspaceId);
  if (found === undefined) return undefined;
  if (found === "expired") {
    return { memberId: "", expiresAt: new Date(0), consume: () => false };
  }
  return {
    memberId: found.memberId,
    expiresAt: found.expiresAt,
    consume: (tx, now) => consumeMemberCode(tx, found.id, now),
  };
}

/** Consumes a pairing code sent by an external account; never reuses one. */
export function tryConsumePairing(
  db: Database,
  connectionId: string,
  externalUserId: string,
  externalLabel: string,
  text: string,
): PairingResult {
  const normalized = normalizeCode(text);
  if (!normalized) return { status: "none" };
  if (!admitPairingAttempt(connectionId, externalUserId, Date.now())) {
    return { status: "none" };
  }
  const found =
    connectionCode(db, connectionId, hashCode(normalized)) ??
    personCode(db, connectionId, normalized);
  if (!found) return { status: "none" };
  const now = new Date();
  if (found.expiresAt.getTime() <= now.getTime()) {
    return { status: "expired" };
  }
  let linked = false;
  db.transaction((tx) => {
    if (!found.consume(tx, now)) return;
    upsertLink(tx, {
      connectionId,
      memberId: found.memberId,
      externalUserId,
      externalLabel,
      now,
    });
    linked = true;
  });
  return linked
    ? { status: "linked", memberId: found.memberId }
    : { status: "none" };
}

export function resolveLinkedMember(
  db: Database,
  connectionId: string,
  externalUserId: string,
): { memberId: string; userId: string | null } | undefined {
  const row = db
    .select({ memberId: gatewayLink.memberId, userId: member.userId })
    .from(gatewayLink)
    .innerJoin(member, eq(member.id, gatewayLink.memberId))
    .where(
      and(
        eq(gatewayLink.connectionId, connectionId),
        eq(gatewayLink.externalUserId, externalUserId),
      ),
    )
    .get();
  // A person without a felis account talks through here only (D-296).
  return row;
}
