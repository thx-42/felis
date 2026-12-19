import {
  type GatewayConnection,
  type GatewayOverview,
  gatewaySecretsSchema,
  hasRight,
} from "@felis/shared";
import { and, asc, count, eq, isNull, or } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import {
  agent,
  gatewayChat,
  gatewayConnection,
  gatewayLink,
  machine,
  member,
} from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { readRoleBook } from "../roles/role-book.ts";
import type { createVault } from "../vault/vault.ts";

export type Vault = ReturnType<typeof createVault>;
export type ConnectionRow = typeof gatewayConnection.$inferSelect;

export function forbidden(): never {
  throw new AppError("FORBIDDEN", "gateway:errors.forbidden");
}

/** Whether this member's roles manage the workspace (owner included). */
export function managesWorkspace(
  db: Database,
  workspaceId: string,
  memberId: string,
): boolean {
  return hasRight(readRoleBook(db, workspaceId), memberId, "workspace");
}

/** The user's seat in a workspace, or the same refusal the API gives outsiders. */
export function selfMember(db: Database, workspaceId: string, userId: string) {
  const row = db
    .select()
    .from(member)
    .where(and(eq(member.workspaceId, workspaceId), eq(member.userId, userId)))
    .get();
  if (!row) {
    throw new AppError("NOT_FOUND", "api:errors.workspaceNotFound");
  }
  return row;
}

export function connectionRow(
  db: Database,
  workspaceId: string,
  connectionId: string,
): ConnectionRow {
  const row = db
    .select()
    .from(gatewayConnection)
    .where(
      and(
        eq(gatewayConnection.id, connectionId),
        eq(gatewayConnection.workspaceId, workspaceId),
      ),
    )
    .get();
  if (!row) {
    throw new AppError("NOT_FOUND", "gateway:errors.connectionNotFound");
  }
  return row;
}

/** A member that must be an agent of this workspace, and not retired. */
export function requireAgentHandle(
  db: Database,
  workspaceId: string,
  memberId: string,
): string {
  const row = db
    .select({ handle: agent.handle, retiredAt: agent.retiredAt })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(and(eq(member.id, memberId), eq(member.workspaceId, workspaceId)))
    .get();
  if (!row || row.retiredAt !== null) {
    throw new AppError("NOT_FOUND", "gateway:errors.agentNotFound");
  }
  return row.handle;
}

export function resolvedMode(
  network: ConnectionRow["network"],
  mode: ConnectionRow["mode"] | undefined,
): ConnectionRow["mode"] {
  if (network === "whatsapp") {
    if (mode === undefined) return "phone";
    if (mode === "default") {
      throw new AppError("INVALID_MODE", "gateway:errors.invalidMode");
    }
    return mode;
  }
  if (network === "imessage") {
    if (mode === undefined) return "default";
    if (mode === "default" || mode === "photon") return mode;
    throw new AppError("INVALID_MODE", "gateway:errors.invalidMode");
  }
  if (mode !== undefined && mode !== "default") {
    throw new AppError("INVALID_MODE", "gateway:errors.invalidMode");
  }
  return "default";
}

function shortId(id: string): string {
  return id.replaceAll("-", "").slice(0, 8).toLowerCase();
}

function keyPart(key: string): string {
  const clean = key
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return clean.slice(0, 24) || "secret";
}

/** Stores each secret in the vault, returning only its `{{vault:...}}` refs. */
export function writeSecrets(
  vault: Vault,
  workspaceId: string,
  connectionId: string,
  network: string,
  raw: Record<string, string>,
): Record<string, string> {
  const parsed = gatewaySecretsSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AppError("INVALID_SECRETS", "gateway:errors.invalidSecrets");
  }
  const prefix = `gateway-${network}-${shortId(connectionId)}`;
  const used = new Set<string>();
  const refs: Record<string, string> = {};
  for (const [key, value] of Object.entries(parsed.data)) {
    let base = `${prefix}-${keyPart(key)}`;
    let name = base.slice(0, 64);
    let suffix = 2;
    while (used.has(name)) {
      base = `${prefix}-${keyPart(key)}`.slice(0, 60);
      name = `${base}_${suffix}`;
      suffix += 1;
    }
    used.add(name);
    refs[key] = vault.set(workspaceId, name, value);
  }
  return refs;
}

const vaultRef = /^\{\{vault:([a-z0-9][a-z0-9_-]{0,63})\}\}$/;

export function vaultNameOfRef(ref: string): string | null {
  return vaultRef.exec(ref)?.[1] ?? null;
}

/** Removes vault entries named by refs; malformed refs are ignored. */
export function removeSecrets(
  vault: Vault,
  workspaceId: string,
  refs: Record<string, string>,
): void {
  for (const ref of Object.values(refs)) {
    const name = vaultNameOfRef(ref);
    if (name) vault.remove(workspaceId, name);
  }
}

export function removeObsoleteSecrets(
  vault: Vault,
  workspaceId: string,
  oldRefs: Record<string, string>,
  newRefs: Record<string, string>,
): void {
  const kept = new Set(
    Object.values(newRefs)
      .map(vaultNameOfRef)
      .filter((name): name is string => name !== null),
  );
  for (const ref of Object.values(oldRefs)) {
    const name = vaultNameOfRef(ref);
    if (name && !kept.has(name)) vault.remove(workspaceId, name);
  }
}

type ViewOptions = { allLinks: boolean; selfMemberId: string };

export function toConnection(
  db: Database,
  row: ConnectionRow,
  options: ViewOptions,
): GatewayConnection {
  const links = db
    .select()
    .from(gatewayLink)
    .where(
      options.allLinks
        ? eq(gatewayLink.connectionId, row.id)
        : and(
            eq(gatewayLink.connectionId, row.id),
            eq(gatewayLink.memberId, options.selfMemberId),
          ),
    )
    .orderBy(asc(gatewayLink.linkedAt), asc(gatewayLink.id))
    .all()
    .map((link) => ({
      id: link.id,
      connectionId: link.connectionId,
      memberId: link.memberId,
      externalUserId: link.externalUserId,
      externalLabel: link.externalLabel,
      linkedAt: link.linkedAt.getTime(),
    }));
  const conversations =
    db
      .select({ total: count() })
      .from(gatewayChat)
      .where(eq(gatewayChat.connectionId, row.id))
      .get()?.total ?? 0;
  const refs = Object.values(row.secretRefsJson);
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    network: row.network,
    mode: row.mode,
    name: row.name,
    accountLabel: row.accountLabel,
    agentMemberId: row.agentMemberId,
    ownerMemberId: row.ownerMemberId,
    groupPolicy: row.groupPolicy,
    paused: row.paused,
    status: row.status,
    lastError: row.lastError,
    config: row.configJson,
    hasSecret: refs.length > 0,
    secretName: refs[0] ? vaultNameOfRef(refs[0]) : null,
    conversationCount: conversations,
    links,
    createdAt: row.createdAt.getTime(),
    updatedAt: row.updatedAt.getTime(),
  };
}

/** A paired Mac can carry iMessage; Docker's or Node's OS names say macOS. */
function isMacMachine(row: typeof machine.$inferSelect): boolean {
  const os = row.description?.os.toLowerCase() ?? "";
  if (/darwin|macos|mac os/.test(os)) return true;
  return row.kind === "device" && row.description?.isolation === "folder";
}

export function assertWorkspaceMachine(
  db: Database,
  workspaceId: string,
  machineId: string | undefined,
): void {
  if (machineId === undefined) return;
  const row = db
    .select({ id: machine.id })
    .from(machine)
    .where(
      and(
        eq(machine.id, machineId),
        or(isNull(machine.workspaceId), eq(machine.workspaceId, workspaceId)),
      ),
    )
    .get();
  if (!row) {
    throw new AppError("NOT_FOUND", "gateway:errors.connectionNotFound");
  }
}

export function macMachines(
  db: Database,
  workspaceId: string,
  onlineMachines?: Set<string>,
): GatewayOverview["macMachines"] {
  return db
    .select()
    .from(machine)
    .where(
      or(isNull(machine.workspaceId), eq(machine.workspaceId, workspaceId)),
    )
    .orderBy(asc(machine.name), asc(machine.id))
    .all()
    .filter(isMacMachine)
    .map((row) => ({
      id: row.id,
      name: row.name,
      online:
        onlineMachines !== undefined
          ? onlineMachines.has(row.id)
          : row.state === "online",
      imessageAccount: null,
    }));
}
