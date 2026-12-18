import { and, eq, gte, inArray, lte, or } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { provider, providerSideUsage, run } from "../db/schema.ts";
import { type ProviderRow, usageTokens } from "./usage-report-range.ts";

/**
 * A workspace's accounts; one lent from someone's own space costs what its
 * owner said it costs, since the workspace has nowhere to say it.
 */
export function accountsOf(db: Database, workspaceId: string): ProviderRow[] {
  const rows = db
    .select()
    .from(provider)
    .where(eq(provider.workspaceId, workspaceId))
    .all();
  const lent = rows.flatMap((row) =>
    row.lentFromId !== null && row.monthlyPrice === null
      ? [row.lentFromId]
      : [],
  );
  if (lent.length === 0) return rows;
  const prices = new Map(
    db
      .select({ id: provider.id, monthlyPrice: provider.monthlyPrice })
      .from(provider)
      .where(inArray(provider.id, lent))
      .all()
      .map((source) => [source.id, source.monthlyPrice]),
  );
  return rows.map((row) =>
    row.lentFromId === null || row.monthlyPrice !== null
      ? row
      : { ...row, monthlyPrice: prices.get(row.lentFromId) ?? null },
  );
}

/** Tokens each of these accounts used over the period, in any workspace. */
function tokensOf(
  db: Database,
  ids: string[],
  from: Date,
  until: Date,
): Map<string, number> {
  const tokens = new Map<string, number>();
  const add = (id: string, count: number) =>
    tokens.set(id, (tokens.get(id) ?? 0) + count);
  const runs = db
    .select({ id: run.providerId, usageJson: run.usageJson })
    .from(run)
    .where(
      and(
        inArray(run.providerId, ids),
        gte(run.startedAt, from),
        lte(run.startedAt, until),
      ),
    )
    .all();
  for (const row of runs) {
    if (row.id === null) continue;
    const { input, output } = usageTokens(row.usageJson);
    add(row.id, input + output);
  }
  const sides = db
    .select({
      id: providerSideUsage.providerId,
      input: providerSideUsage.inputTokens,
      output: providerSideUsage.outputTokens,
    })
    .from(providerSideUsage)
    .where(
      and(
        inArray(providerSideUsage.providerId, ids),
        gte(providerSideUsage.at, from),
        lte(providerSideUsage.at, until),
      ),
    )
    .all();
  for (const row of sides) add(row.id, row.input + row.output);
  return tokens;
}

/**
 * The part of a shared subscription's price each of this workspace's rows
 * pays: its share of the account's tokens over the period, wherever it was
 * used, so that one's own space and the workspaces it lends to never count
 * the same price twice (D-287). Unused, the price stays with its owner.
 */
export function sharesOf(
  db: Database,
  providers: ProviderRow[],
  from: Date,
  until: Date,
): Map<string, number> {
  const sources = [
    ...new Set(providers.map((row) => row.lentFromId ?? row.id)),
  ];
  if (sources.length === 0) return new Map();
  const group = db
    .select({ id: provider.id, source: provider.lentFromId })
    .from(provider)
    .where(
      or(inArray(provider.id, sources), inArray(provider.lentFromId, sources)),
    )
    .all();
  const tokens = tokensOf(
    db,
    group.map((row) => row.id),
    from,
    until,
  );
  const totals = new Map<string, number>();
  for (const row of group) {
    const source = row.source ?? row.id;
    totals.set(source, (totals.get(source) ?? 0) + (tokens.get(row.id) ?? 0));
  }
  return new Map(
    providers.map((row) => {
      const total = totals.get(row.lentFromId ?? row.id) ?? 0;
      if (total === 0) return [row.id, row.lentFromId === null ? 1 : 0];
      return [row.id, (tokens.get(row.id) ?? 0) / total];
    }),
  );
}
