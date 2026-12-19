import type {
  CreateGatewayConnection,
  GatewayConnection,
  UpdateGatewayConnection,
} from "@felis/shared";
import { and, count, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import {
  gatewayConnection,
  gatewayGuest,
  gatewayLink,
  gatewayPreference,
} from "../db/schema.ts";
import { AppError } from "../errors.ts";
import {
  assertWorkspaceMachine,
  type ConnectionRow,
  connectionRow,
  forbidden,
  managesWorkspace,
  removeObsoleteSecrets,
  removeSecrets,
  requireAgentHandle,
  resolvedMode,
  selfMember,
  toConnection,
  type Vault,
  writeSecrets,
} from "./store-helpers.ts";

export { getOverview, isWorkspaceManager } from "./store-overview.ts";

const personalLimit = 5;

function assertPersonalLimit(
  db: Database,
  workspaceId: string,
  ownerMemberId: string,
): void {
  const total =
    db
      .select({ total: count() })
      .from(gatewayConnection)
      .where(
        and(
          eq(gatewayConnection.workspaceId, workspaceId),
          eq(gatewayConnection.network, "whatsapp"),
          eq(gatewayConnection.mode, "agent"),
          eq(gatewayConnection.ownerMemberId, ownerMemberId),
        ),
      )
      .get()?.total ?? 0;
  if (total >= personalLimit) {
    throw new AppError("LIMIT_REACHED", "gateway:errors.whatsappAgentLimit");
  }
}

function mayManage(
  db: Database,
  workspaceId: string,
  row: ConnectionRow,
  selfId: string,
): { canManage: boolean } {
  const canManage = managesWorkspace(db, workspaceId, selfId);
  if (row.ownerMemberId !== null) {
    if (row.ownerMemberId !== selfId) forbidden();
  } else if (!canManage) {
    forbidden();
  }
  return { canManage };
}

export function createConnection(
  db: Database,
  vault: Vault,
  workspaceId: string,
  userId: string,
  input: CreateGatewayConnection,
): GatewayConnection {
  const self = selfMember(db, workspaceId, userId);
  const canManage = managesWorkspace(db, workspaceId, self.id);
  const mode = resolvedMode(input.network, input.mode);
  const personal = input.network === "whatsapp" && mode === "agent";
  if (!personal && !canManage) forbidden();
  if (personal) assertPersonalLimit(db, workspaceId, self.id);
  const handle = requireAgentHandle(db, workspaceId, input.agentMemberId);
  assertWorkspaceMachine(db, workspaceId, input.config?.machineId);
  const id = newId();
  const now = new Date();
  const secretRefsJson = writeSecrets(
    vault,
    workspaceId,
    id,
    input.network,
    input.secrets ?? {},
  );
  const row = db
    .insert(gatewayConnection)
    .values({
      id,
      workspaceId,
      network: input.network,
      mode,
      name: input.name ?? handle,
      agentMemberId: input.agentMemberId,
      ownerMemberId: personal ? self.id : null,
      groupPolicy: personal ? "never" : (input.groupPolicy ?? "mention"),
      status: personal ? "beta_pending" : "disconnected",
      configJson: input.config ?? {},
      secretRefsJson,
      createdAt: now,
      updatedAt: now,
    })
    .returning()
    .get();
  return toConnection(db, row, {
    allLinks: canManage || personal,
    selfMemberId: self.id,
  });
}

export function updateConnection(
  db: Database,
  vault: Vault,
  workspaceId: string,
  userId: string,
  connectionId: string,
  input: UpdateGatewayConnection,
): GatewayConnection {
  const self = selfMember(db, workspaceId, userId);
  const row = connectionRow(db, workspaceId, connectionId);
  const { canManage } = mayManage(db, workspaceId, row, self.id);
  const changes: Partial<typeof gatewayConnection.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (input.name !== undefined) changes.name = input.name;
  if (input.agentMemberId !== undefined) {
    changes.name = requireAgentHandle(db, workspaceId, input.agentMemberId);
    changes.agentMemberId = input.agentMemberId;
  }
  if (input.groupPolicy !== undefined && row.ownerMemberId === null) {
    changes.groupPolicy = input.groupPolicy;
  }
  if (input.paused !== undefined) changes.paused = input.paused;
  if (input.config !== undefined) {
    assertWorkspaceMachine(db, workspaceId, input.config.machineId);
    changes.configJson = input.config;
  }
  let nextRefs: Record<string, string> | undefined;
  if (input.secrets !== undefined) {
    // A field left empty keeps its old secret: only the typed ones change.
    nextRefs = {
      ...row.secretRefsJson,
      ...writeSecrets(
        vault,
        workspaceId,
        connectionId,
        row.network,
        input.secrets,
      ),
    };
    changes.secretRefsJson = nextRefs;
  }
  const updated = db.transaction((tx) => {
    if (
      (changes.agentMemberId && changes.agentMemberId !== row.agentMemberId) ||
      input.secrets?.botToken
    ) {
      tx.delete(gatewayGuest)
        .where(eq(gatewayGuest.connectionId, connectionId))
        .run();
    }
    return tx
      .update(gatewayConnection)
      .set(changes)
      .where(eq(gatewayConnection.id, connectionId))
      .returning()
      .get();
  });
  if (!updated) {
    throw new AppError("NOT_FOUND", "gateway:errors.connectionNotFound");
  }
  if (nextRefs !== undefined) {
    removeObsoleteSecrets(vault, workspaceId, row.secretRefsJson, nextRefs);
  }
  return toConnection(db, updated, {
    allLinks: row.ownerMemberId === null ? canManage : true,
    selfMemberId: self.id,
  });
}

export function deleteConnection(
  db: Database,
  vault: Vault,
  workspaceId: string,
  userId: string,
  connectionId: string,
): void {
  const self = selfMember(db, workspaceId, userId);
  const row = connectionRow(db, workspaceId, connectionId);
  mayManage(db, workspaceId, row, self.id);
  removeSecrets(vault, workspaceId, row.secretRefsJson);
  db.delete(gatewayConnection)
    .where(eq(gatewayConnection.id, connectionId))
    .run();
}

export function unlinkMember(
  db: Database,
  workspaceId: string,
  userId: string,
  connectionId: string,
  targetMemberId: string,
): void {
  const self = selfMember(db, workspaceId, userId);
  const row = connectionRow(db, workspaceId, connectionId);
  if (targetMemberId !== self.id) {
    if (
      row.ownerMemberId !== null ||
      !managesWorkspace(db, workspaceId, self.id)
    ) {
      forbidden();
    }
  }
  db.delete(gatewayLink)
    .where(
      and(
        eq(gatewayLink.connectionId, connectionId),
        eq(gatewayLink.memberId, targetMemberId),
      ),
    )
    .run();
}

export function setPreference(
  db: Database,
  workspaceId: string,
  userId: string,
  connectionId: string | null,
): void {
  const self = selfMember(db, workspaceId, userId);
  if (connectionId !== null) {
    connectionRow(db, workspaceId, connectionId);
    const link = db
      .select({ id: gatewayLink.id })
      .from(gatewayLink)
      .where(
        and(
          eq(gatewayLink.connectionId, connectionId),
          eq(gatewayLink.memberId, self.id),
        ),
      )
      .get();
    if (!link) forbidden();
  }
  const now = new Date();
  db.insert(gatewayPreference)
    .values({
      workspaceId,
      memberId: self.id,
      connectionId,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [gatewayPreference.workspaceId, gatewayPreference.memberId],
      set: { connectionId, updatedAt: now },
    })
    .run();
}
