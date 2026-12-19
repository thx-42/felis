import { randomBytes } from "node:crypto";
import { and, eq, gt, isNull, lte } from "drizzle-orm";
import { seatOf } from "../agents/seat.ts";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { gatewayChat, gatewayGuest, gatewayLink } from "../db/schema.ts";
import { guestModel } from "./guest-model.ts";
import { codeLifetimeMs, hashCode } from "./pairing.ts";
import {
  connectionRow,
  forbidden,
  managesWorkspace,
  selfMember,
} from "./store-helpers.ts";

function managed(
  db: Database,
  workspaceId: string,
  userId: string,
  connectionId: string,
) {
  const self = selfMember(db, workspaceId, userId);
  const row = connectionRow(db, workspaceId, connectionId);
  if (
    row.network !== "telegram" ||
    row.ownerMemberId ||
    !managesWorkspace(db, workspaceId, self.id)
  )
    forbidden();
  return row;
}

export async function inviteGuest(
  db: Database,
  workspaceId: string,
  userId: string,
  connectionId: string,
) {
  const connection = managed(db, workspaceId, userId, connectionId);
  const agentMemberId = connection.agentMemberId;
  if (!agentMemberId) return forbidden();
  const owner = seatOf(db, agentMemberId)?.ownerUserId;
  if (owner && owner !== userId) forbidden();
  await guestModel(db, connection, agentMemberId);
  if (
    managed(db, workspaceId, userId, connectionId).agentMemberId !==
    agentMemberId
  )
    forbidden();
  const code = `G-${randomBytes(12).toString("hex").toUpperCase()}`;
  const expiresAt = new Date(Date.now() + codeLifetimeMs);
  db.transaction((tx) => {
    tx.delete(gatewayGuest)
      .where(
        and(
          eq(gatewayGuest.connectionId, connectionId),
          isNull(gatewayGuest.externalUserId),
          lte(gatewayGuest.expiresAt, new Date()),
        ),
      )
      .run();
    tx.insert(gatewayGuest)
      .values({
        id: newId(),
        connectionId,
        agentMemberId,
        codeHash: hashCode(code),
        expiresAt,
      })
      .run();
  });
  return { code, connectionId, expiresAt: expiresAt.getTime() };
}

export function revokeGuest(
  db: Database,
  workspaceId: string,
  userId: string,
  connectionId: string,
  id: string,
) {
  managed(db, workspaceId, userId, connectionId);
  db.delete(gatewayGuest)
    .where(
      and(eq(gatewayGuest.connectionId, connectionId), eq(gatewayGuest.id, id)),
    )
    .run();
}

export function guestOf(
  db: Pick<Database, "select">,
  connectionId: string,
  externalUserId: string,
) {
  return db
    .select()
    .from(gatewayGuest)
    .where(
      and(
        eq(gatewayGuest.connectionId, connectionId),
        eq(gatewayGuest.externalUserId, externalUserId),
      ),
    )
    .get();
}

export function acceptGuest(
  db: Database,
  connectionId: string,
  agentMemberId: string,
  externalUserId: string,
  externalLabel: string,
  externalChatId: string,
  code: string,
) {
  return db.transaction((tx) => {
    const linked = tx
      .select({ id: gatewayLink.id })
      .from(gatewayLink)
      .where(
        and(
          eq(gatewayLink.connectionId, connectionId),
          eq(gatewayLink.externalUserId, externalUserId),
        ),
      )
      .get();
    if (linked || guestOf(tx, connectionId, externalUserId)) return false;
    const accepted =
      tx
        .update(gatewayGuest)
        .set({
          externalUserId,
          externalLabel: externalLabel.trim().slice(0, 100) || externalUserId,
          codeHash: null,
        })
        .where(
          and(
            eq(gatewayGuest.connectionId, connectionId),
            eq(gatewayGuest.agentMemberId, agentMemberId),
            eq(gatewayGuest.codeHash, hashCode(code)),
            isNull(gatewayGuest.externalUserId),
            gt(gatewayGuest.expiresAt, new Date()),
          ),
        )
        .run().changes === 1;
    if (accepted) {
      // Detach old member routes so late replies and approvals cannot reach a guest.
      tx.delete(gatewayChat)
        .where(
          and(
            eq(gatewayChat.connectionId, connectionId),
            eq(gatewayChat.externalChatId, externalChatId),
            eq(gatewayChat.isGroup, false),
          ),
        )
        .run();
    }
    return accepted;
  });
}
