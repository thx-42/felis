import type { DevtoolsEntry } from "@felis/shared";
import type { Database } from "../db/database.ts";
import type { Pricing } from "../providers/pricing.ts";
import {
  costFor,
  isSubscription,
  manualPrice,
} from "../providers/usage-report-range.ts";
import { accountsOf } from "../providers/usage-report-shares.ts";

type RunCost = { providerId: string; model: string };

function requestCost(
  price: { inputTokens: number | null; outputTokens: number | null },
  source: Parameters<typeof manualPrice>[0],
  pricing: Pricing | undefined,
  model: string,
): number | null {
  if (isSubscription(source)) return null;
  if (price.inputTokens === null && price.outputTokens === null) return null;
  const found = manualPrice(source) ?? pricing?.priceOf(model) ?? null;
  return costFor(found, price.inputTokens ?? 0, price.outputTokens ?? 0);
}

/** Adds each request's cost, when its price is known and it is not a subscription. */
export function applyCosts(
  db: Database,
  workspaceId: string,
  pricing: Pricing | undefined,
  entries: DevtoolsEntry[],
  runs: ReadonlyMap<string, RunCost>,
): { entries: DevtoolsEntry[]; costUsd: number | null } {
  const accounts = new Map(
    accountsOf(db, workspaceId).map((row) => [row.id, row]),
  );
  let total: number | null = null;
  const priced = entries.map((entry): DevtoolsEntry => {
    if (entry.type !== "REQUEST" || entry.runId === null) return entry;
    const run = runs.get(entry.runId);
    const source = run === undefined ? undefined : accounts.get(run.providerId);
    if (run === undefined || source === undefined) return entry;
    const cost = requestCost(entry, source, pricing, run.model);
    if (cost !== null) total = (total ?? 0) + cost;
    return { ...entry, costUsd: cost };
  });
  return { entries: priced, costUsd: total };
}
