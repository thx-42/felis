import type { GatewayOverview } from "@felis/shared";
import { and, asc, eq, isNotNull } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import {
  gatewayConnection,
  gatewayGuest,
  gatewayLink,
  gatewayPreference,
  member,
} from "../db/schema.ts";
import {
  macMachines,
  managesWorkspace,
  selfMember,
  toConnection,
} from "./store-helpers.ts";

/** Whether the user's roles manage the workspace (owner included). */
export function isWorkspaceManager(
  db: Database,
  workspaceId: string,
  userId: string,
): boolean {
  const me = db
    .select({ id: member.id })
    .from(member)
    .where(and(eq(member.workspaceId, workspaceId), eq(member.userId, userId)))
    .get();
  return me !== undefined && managesWorkspace(db, workspaceId, me.id);
}

export function getOverview(
  db: Database,
  workspaceId: string,
  userId: string,
  onlineMachines?: Set<string>,
): GatewayOverview {
  const self = selfMember(db, workspaceId, userId);
  const canManage = managesWorkspace(db, workspaceId, self.id);
  const rows = db
    .select()
    .from(gatewayConnection)
    .where(eq(gatewayConnection.workspaceId, workspaceId))
    .orderBy(asc(gatewayConnection.createdAt), asc(gatewayConnection.id))
    .all();
  const linkedToSelf = new Set(
    db
      .select({ connectionId: gatewayLink.connectionId })
      .from(gatewayLink)
      .where(eq(gatewayLink.memberId, self.id))
      .all()
      .map((row) => row.connectionId),
  );
  const visible = rows.filter((row) => {
    if (row.ownerMemberId !== null) return row.ownerMemberId === self.id;
    return canManage || !row.paused || linkedToSelf.has(row.id);
  });
  const connections = visible.map((row) =>
    toConnection(db, row, { allLinks: canManage, selfMemberId: self.id }),
  );
  if (canManage) {
    for (const connection of connections) {
      if (connection.network !== "telegram") continue;
      connection.guests = db
        .select({
          id: gatewayGuest.id,
          externalLabel: gatewayGuest.externalLabel,
        })
        .from(gatewayGuest)
        .where(
          and(
            eq(gatewayGuest.connectionId, connection.id),
            isNotNull(gatewayGuest.externalUserId),
          ),
        )
        .all();
    }
  }
  const preference = db
    .select({ connectionId: gatewayPreference.connectionId })
    .from(gatewayPreference)
    .where(
      and(
        eq(gatewayPreference.workspaceId, workspaceId),
        eq(gatewayPreference.memberId, self.id),
      ),
    )
    .get();
  const notify =
    preference?.connectionId &&
    connections.some((one) => one.id === preference.connectionId)
      ? preference.connectionId
      : null;
  return {
    connections,
    notifyConnectionId: notify,
    canManage,
    selfMemberId: self.id,
    macMachines: macMachines(db, workspaceId, onlineMachines),
  };
}
