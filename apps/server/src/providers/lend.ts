import { and, eq, isNull } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { provider, workspace } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import type { ProviderRow } from "./account.ts";

/** A name no provider in this workspace has: "preset", then "preset-2"… */
export function freeProviderName(
  db: Database,
  workspaceId: string,
  base: string,
): string {
  const taken = new Set(
    db
      .select({ name: provider.name })
      .from(provider)
      .where(eq(provider.workspaceId, workspaceId))
      .all()
      .map((row) => row.name),
  );
  if (!taken.has(base)) return base;
  let suffix = 2;
  while (taken.has(`${base}-${suffix}`)) suffix += 1;
  return `${base}-${suffix}`;
}

/** Accounts connected in the person's own space, which they may lend. */
function spaceAccounts(db: Database, userId: string): ProviderRow[] {
  return db
    .select({ row: provider })
    .from(provider)
    .innerJoin(workspace, eq(workspace.id, provider.workspaceId))
    .where(and(eq(workspace.ownerUserId, userId), isNull(provider.lentFromId)))
    .all()
    .map(({ row }) => row);
}

function link(
  db: Database,
  workspaceId: string,
  source: ProviderRow,
  ownerOnly: boolean,
): ProviderRow {
  const row = {
    id: newId(),
    workspaceId,
    preset: source.preset,
    name: freeProviderName(db, workspaceId, source.name),
    baseUrl: source.baseUrl,
    apiKeyRef: null,
    lentFromId: source.id,
    ownerOnly,
    // Caps and prices are the workspace's own, set where it is used.
    monthlyTokenCap: null,
    inputPricePerMillion: null,
    outputPricePerMillion: null,
    monthlyPrice: null,
  };
  db.insert(provider).values(row).run();
  return row;
}

/**
 * Uses one of the caller's own accounts in a workspace. Nothing is copied: a
 * subscription's rotating login cannot live twice.
 */
export function lendAccount(
  db: Database,
  userId: string,
  workspaceId: string,
  input: { providerId: string; ownerOnly: boolean },
): ProviderRow {
  const source = spaceAccounts(db, userId).find(
    (row) => row.id === input.providerId,
  );
  if (!source || source.workspaceId === workspaceId) {
    throw new AppError("NOT_FOUND", "api:errors.providerNotFound");
  }
  const lent = db
    .select({ id: provider.id })
    .from(provider)
    .where(
      and(
        eq(provider.workspaceId, workspaceId),
        eq(provider.lentFromId, source.id),
      ),
    )
    .get();
  if (lent) throw new AppError("PROVIDER_EXISTS", "api:errors.providerExists");
  return link(db, workspaceId, source, input.ownerOnly);
}

/**
 * The first run connects accounts before any workspace exists: the one created
 * next uses them, for their owner alone (D-209, D-213).
 */
export function lendSpaceAccounts(
  db: Database,
  userId: string,
  workspaceId: string,
): void {
  for (const source of spaceAccounts(db, userId)) {
    link(db, workspaceId, source, true);
  }
}
