import type { ProviderLimits, ProviderUsage, RunUsage } from "@felis/shared";
import { and, eq, gte, sum } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { provider, providerSideUsage, run } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { totals } from "../runs/stats.ts";

type ProviderRow = typeof provider.$inferSelect;

/** The first instant of the calendar month, in the server's time. */
export function monthStart(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), 1);
}

/**
 * Records the tokens a provider used outside a run of its own (a delegation,
 * a call without tools), so that they count in its cap (D-159).
 */
export function recordProviderUsage(
  db: Database,
  providerId: string,
  usage: RunUsage | undefined,
  at = new Date(),
): void {
  const inputTokens = usage?.inputTokens ?? 0;
  const outputTokens = usage?.outputTokens ?? 0;
  if (inputTokens + outputTokens === 0) return;
  db.insert(providerSideUsage)
    .values({ id: newId(), providerId, inputTokens, outputTokens, at })
    .run();
}

/** The tokens a provider used since the month began, runs or not (D-138). */
export function monthTokens(
  db: Database,
  providerId: string,
  now: Date,
): { inputTokens: number; outputTokens: number } {
  const rows = db
    .select({ usageJson: run.usageJson })
    .from(run)
    .where(
      and(eq(run.providerId, providerId), gte(run.startedAt, monthStart(now))),
    )
    .all();
  const { inputTokens, outputTokens } = totals(rows);
  const side = db
    .select({
      input: sum(providerSideUsage.inputTokens).mapWith(Number),
      output: sum(providerSideUsage.outputTokens).mapWith(Number),
    })
    .from(providerSideUsage)
    .where(
      and(
        eq(providerSideUsage.providerId, providerId),
        gte(providerSideUsage.at, monthStart(now)),
      ),
    )
    .get();
  return {
    inputTokens: inputTokens + (side?.input ?? 0),
    outputTokens: outputTokens + (side?.output ?? 0),
  };
}

export function providerUsage(
  db: Database,
  row: ProviderRow,
  now: Date,
): ProviderUsage {
  return {
    providerId: row.id,
    monthlyTokenCap: row.monthlyTokenCap,
    inputPricePerMillion: row.inputPricePerMillion,
    outputPricePerMillion: row.outputPricePerMillion,
    monthlyPrice: row.monthlyPrice,
    ...monthTokens(db, row.id, now),
  };
}

export function setProviderLimits(
  db: Database,
  providerId: string,
  limits: ProviderLimits,
): void {
  db.update(provider).set(limits).where(eq(provider.id, providerId)).run();
}

/**
 * At its monthly cap, a provider starts no new turn (D-138). A turn already
 * going on is never cut: only its start is checked.
 */
export function requireTurnAllowed(
  db: Database,
  runId: string,
  row: ProviderRow,
  now = new Date(),
): void {
  if (row.monthlyTokenCap === null) return;
  // A new turn has no provider yet; a resumed one keeps going past the cap.
  const started = db
    .select({ providerId: run.providerId })
    .from(run)
    .where(eq(run.id, runId))
    .get();
  if (started?.providerId !== "") return;
  requireBudget(db, row, now);
}

export function requireBudget(
  db: Database,
  row: ProviderRow,
  now = new Date(),
): void {
  if (row.monthlyTokenCap === null) return;
  const used = monthTokens(db, row.id, now);
  if (used.inputTokens + used.outputTokens < row.monthlyTokenCap) return;
  throw new AppError("PROVIDER_TOKEN_CAP", "runs:errors.tokenCap", {
    params: { name: row.name, cap: String(row.monthlyTokenCap) },
  });
}
