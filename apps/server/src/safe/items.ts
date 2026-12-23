import type {
  SafeItemDetail,
  SafeItemSummary,
  SaveSafeItem,
} from "@felis/shared";
import { and, asc, count, desc, eq, gt, inArray } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { safeItem, safeUse } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import {
  fieldsView,
  type ItemCrypto,
  openFields,
  sealFields,
  subtitleOf,
} from "./fields.ts";
import { requireSafe } from "./safes.ts";

export type ItemRow = typeof safeItem.$inferSelect;
type Who = { workspaceId: string; userId: string; memberId: string };
type Deps = { db: Database; crypto: ItemCrypto };

const recentMs = 7 * 24 * 3600_000;

function blockedRecently(db: Database, itemId: string): number {
  const row = db
    .select({ n: count() })
    .from(safeUse)
    .where(
      and(
        eq(safeUse.itemId, itemId),
        eq(safeUse.verdict, "block"),
        gt(safeUse.createdAt, new Date(Date.now() - recentMs)),
      ),
    )
    .get();
  return row?.n ?? 0;
}

function lastUse(db: Database, itemId: string): SafeItemSummary["lastUse"] {
  const row = db
    .select({ agentMemberId: safeUse.agentMemberId, at: safeUse.createdAt })
    .from(safeUse)
    .where(and(eq(safeUse.itemId, itemId), eq(safeUse.verdict, "allow")))
    .orderBy(desc(safeUse.createdAt))
    .limit(1)
    .get();
  return row
    ? { agentMemberId: row.agentMemberId, at: row.at.toISOString() }
    : null;
}

const listedUses = 100;

/** Who used these items since the month began. */
export function usesOf(db: Database, itemIds: string[], now = new Date()) {
  if (itemIds.length === 0) return { uses: [], usesCount: 0 };
  const since = new Date(now.getFullYear(), now.getMonth(), 1);
  const mine = and(
    inArray(safeUse.itemId, itemIds),
    gt(safeUse.createdAt, since),
  );
  const total = db.select({ n: count() }).from(safeUse).where(mine).get();
  const rows = db
    .select()
    .from(safeUse)
    .where(mine)
    .orderBy(desc(safeUse.createdAt))
    .limit(listedUses)
    .all();
  return {
    uses: rows.map((use) => ({ ...useView(use), itemId: use.itemId })),
    usesCount: total?.n ?? 0,
  };
}

function useView(use: typeof safeUse.$inferSelect) {
  return {
    id: use.id,
    agentMemberId: use.agentMemberId,
    threadId: use.threadId,
    verdict: use.verdict,
    reason: use.reason,
    at: use.createdAt.toISOString(),
  };
}

export function itemSummary(db: Database, row: ItemRow): SafeItemSummary {
  return {
    id: row.id,
    safeId: row.safeId,
    kind: row.kind,
    name: row.name,
    description: row.description,
    subtitle: row.subtitle,
    sites: row.sites,
    allAgents: row.allAgents,
    agentIds: row.agentIds,
    createdByAgentId: row.createdByAgentId,
    blocked: blockedRecently(db, row.id),
    lastUse: lastUse(db, row.id),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function itemsIn(db: Database, safeIds: string[]): ItemRow[] {
  if (safeIds.length === 0) return [];
  return db
    .select()
    .from(safeItem)
    .where(inArray(safeItem.safeId, safeIds))
    .orderBy(asc(safeItem.name))
    .all();
}

/** An item of a vault the human may read (or edit). */
export function requireItem(
  db: Database,
  itemId: string,
  who: Who,
  need: "read" | "edit",
): ItemRow {
  const row = db.select().from(safeItem).where(eq(safeItem.id, itemId)).get();
  if (!row || row.workspaceId !== who.workspaceId) {
    throw new AppError("NOT_FOUND", "api:errors.notFound");
  }
  requireSafe(db, row.safeId, who, need);
  return row;
}

export function itemDetail(deps: Deps, row: ItemRow): SafeItemDetail {
  const uses = deps.db
    .select()
    .from(safeUse)
    .where(eq(safeUse.itemId, row.id))
    .orderBy(desc(safeUse.createdAt))
    .limit(20)
    .all();
  return {
    ...itemSummary(deps.db, row),
    fields: fieldsView(openFields(deps.crypto, row)),
    uses: uses.map(useView),
  };
}

function nameTaken(
  db: Database,
  workspaceId: string,
  name: string,
  id: string,
) {
  const found = db
    .select({ id: safeItem.id })
    .from(safeItem)
    .where(and(eq(safeItem.workspaceId, workspaceId), eq(safeItem.name, name)))
    .get();
  return found !== undefined && found.id !== id;
}

/** Creates an item, or changes one (`itemId`); a new one needs its fields. */
export function saveItem(
  deps: Deps,
  who: Who,
  input: SaveSafeItem,
  itemId?: string,
): ItemRow {
  const { db } = deps;
  requireSafe(db, input.safeId, who, "edit");
  const known = itemId ? requireItem(db, itemId, who, "edit") : undefined;
  if (!known && !input.fields) {
    throw new AppError("SAFE_FIELDS_REQUIRED", "api:errors.safeFieldsRequired");
  }
  if (
    known &&
    input.unchangedSince !== undefined &&
    input.unchangedSince !== known.updatedAt.toISOString()
  ) {
    throw new AppError("SAFE_ITEM_STALE", "api:errors.safeItemStale");
  }
  if (known?.kind === "passkey" && input.fields) {
    throw new AppError("SAFE_PASSKEY_FIXED", "api:errors.safePasskeyFixed");
  }
  const id = known?.id ?? newId();
  if (nameTaken(db, who.workspaceId, input.name, id)) {
    throw new AppError("SAFE_ITEM_EXISTS", "api:errors.safeItemExists", {
      params: { name: input.name },
    });
  }
  const now = new Date();
  const place = { id, workspaceId: who.workspaceId };
  const sealed = input.fields && {
    kind: input.fields.kind,
    subtitle: subtitleOf(input.fields),
    ...sealFields(deps.crypto, place, input.fields),
  };
  const common = {
    safeId: input.safeId,
    name: input.name,
    description: input.description,
    sites: input.sites,
    allAgents: input.allAgents,
    agentIds: input.agentIds,
    updatedAt: now,
    ...sealed,
  };
  if (known) {
    db.update(safeItem).set(common).where(eq(safeItem.id, id)).run();
    return { ...known, ...common };
  }
  if (!sealed)
    throw new AppError("SAFE_FIELDS_REQUIRED", "api:errors.safeFieldsRequired");
  const row: ItemRow = {
    ...common,
    ...sealed,
    ...place,
    createdByAgentId: null,
    createdAt: now,
  };
  db.insert(safeItem).values(row).run();
  return row;
}

export function deleteItem(db: Database, who: Who, itemId: string): void {
  const row = requireItem(db, itemId, who, "edit");
  db.delete(safeItem).where(eq(safeItem.id, row.id)).run();
}
