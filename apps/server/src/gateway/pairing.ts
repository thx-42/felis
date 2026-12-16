import { createHash, randomBytes } from "node:crypto";
import type { GatewayPairing } from "@felis/shared";
import { and, eq, isNull, or } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { gatewayLink, gatewayPairing, member } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { connectionRow, selfMember } from "./store-helpers.ts";

const codeLifetimeMs = 10 * 60_000;
/** Unambiguous base32: no 0, 1, I, L, O or U that look alike when typed. */
const codeAlphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const prefixAlphabet = "ABCDEFGHJKMNPQRSTUVWXYZ";

export type PairingResult =
  | { status: "linked"; memberId: string }
  | { status: "expired" }
  | { status: "none" };

function randomChars(length: number, alphabet: string): string {
  const bytes = randomBytes(length);
  let out = "";
  for (let index = 0; index < length; index += 1) {
    out += alphabet.charAt((bytes[index] ?? 0) % alphabet.length);
  }
  return out;
}

function normalizeCode(text: string): string {
  return text.trim().toUpperCase();
}

function hashCode(code: string): string {
  return createHash("sha256").update(code, "utf8").digest("hex");
}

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
  const prefix = randomChars(3, prefixAlphabet);
  const suffix = randomChars(4, codeAlphabet);
  const code = `${prefix}-${suffix}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + codeLifetimeMs);
  db.insert(gatewayPairing)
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
  const codeHash = hashCode(normalized);
  const rows = db
    .select()
    .from(gatewayPairing)
    .where(
      and(
        eq(gatewayPairing.connectionId, connectionId),
        isNull(gatewayPairing.consumedAt),
        eq(gatewayPairing.codeHash, codeHash),
      ),
    )
    .all();
  const found = rows[0];
  if (!found) return { status: "none" };
  const now = new Date();
  if (found.expiresAt.getTime() <= now.getTime()) {
    return { status: "expired" };
  }
  let linked = false;
  db.transaction((tx) => {
    const changed = tx
      .update(gatewayPairing)
      .set({ consumedAt: now })
      .where(
        and(eq(gatewayPairing.id, found.id), isNull(gatewayPairing.consumedAt)),
      )
      .run();
    if (changed.changes !== 1) return;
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
): { memberId: string; userId: string } | undefined {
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
  if (!row?.userId) return undefined;
  return { memberId: row.memberId, userId: row.userId };
}

/** Links the owner's first DM on a personal WhatsApp Agent; no one else. */
export function autoLinkOwner(
  db: Database,
  input: {
    connectionId: string;
    ownerMemberId: string;
    externalUserId: string;
    externalLabel: string;
  },
): { memberId: string; userId: string } | undefined {
  const owner = db
    .select({ id: member.id, userId: member.userId })
    .from(member)
    .where(eq(member.id, input.ownerMemberId))
    .get();
  if (!owner?.userId) return undefined;
  const existing = db
    .select({ id: gatewayLink.id })
    .from(gatewayLink)
    .where(
      and(
        eq(gatewayLink.connectionId, input.connectionId),
        eq(gatewayLink.memberId, input.ownerMemberId),
      ),
    )
    .get();
  if (existing) return undefined;
  const taken = db
    .select({ id: gatewayLink.id })
    .from(gatewayLink)
    .where(
      and(
        eq(gatewayLink.connectionId, input.connectionId),
        eq(gatewayLink.externalUserId, input.externalUserId),
      ),
    )
    .get();
  if (taken) return undefined;
  db.insert(gatewayLink)
    .values({
      id: newId(),
      connectionId: input.connectionId,
      memberId: input.ownerMemberId,
      externalUserId: input.externalUserId,
      externalLabel: input.externalLabel,
      linkedAt: new Date(),
    })
    .run();
  return { memberId: input.ownerMemberId, userId: owner.userId };
}
