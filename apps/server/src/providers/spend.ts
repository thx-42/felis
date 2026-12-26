import type { AiSettingsView } from "@felis/shared";
import { and, eq, inArray, isNull, lt, or } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { provider, run, workspaceAi } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { aiSettingsOf } from "./ai-settings.ts";
import type { Pricing } from "./pricing.ts";
import { monthStart } from "./token-cap.ts";
import { turnStarted } from "./turn-started.ts";
import {
  costFor,
  isSubscription,
  type ProviderRow,
  priceFor,
  selectRuns,
  selectSideUsage,
  usageTokens,
} from "./usage-report-range.ts";
import { accountsOf } from "./usage-report-shares.ts";

const warnAt = 0.8;

/** A space is told once a month that its cap is near, restarts included. */
function tellsNear(db: Database, workspaceId: string, now: Date): boolean {
  const { changes } = db
    .update(workspaceAi)
    .set({ nearToldAt: now })
    .where(
      and(
        eq(workspaceAi.workspaceId, workspaceId),
        or(
          isNull(workspaceAi.nearToldAt),
          lt(workspaceAi.nearToldAt, monthStart(now)),
        ),
      ),
    )
    .run();
  return changes > 0;
}

/**
 * What the accounts billed by use cost a space since the month began, in
 * dollars. A subscription costs the same whatever it does: it counts for nothing.
 */
export function monthSpend(
  db: Database,
  workspaceId: string,
  pricing: Pricing | undefined,
  now = new Date(),
): number {
  const billed = new Map(
    accountsOf(db, workspaceId)
      .filter((row) => !isSubscription(row))
      .map((row) => [row.id, row]),
  );
  const since = monthStart(now);
  let spent = 0;
  for (const row of selectRuns(db, workspaceId, since, now)) {
    const source = billed.get(row.providerId);
    if (!source) continue;
    const { input, output } = usageTokens(row.usageJson);
    const price = priceFor(source, row.model, pricing);
    spent += costFor(price, input, output) ?? 0;
  }
  for (const row of selectSideUsage(db, workspaceId, since, now)) {
    const source = billed.get(row.providerId);
    if (!source) continue;
    const price = priceFor(source, row.model, pricing);
    spent += costFor(price, row.inputTokens, row.outputTokens) ?? 0;
  }
  return spent;
}

/** What each conversation cost, in dollars; one on a subscription is left out. */
export function threadCosts(
  db: Database,
  threadIds: string[],
  pricing: Pricing | undefined,
): Map<string, number> {
  const costs = new Map<string, number>();
  const rows = db
    .select({ run, provider })
    .from(run)
    .innerJoin(provider, eq(provider.id, run.providerId))
    .where(inArray(run.threadId, threadIds))
    .all();
  for (const row of rows) {
    if (isSubscription(row.provider)) continue;
    const { input, output } = usageTokens(row.run.usageJson);
    const price = priceFor(row.provider, row.run.model, pricing);
    const cost = costFor(price, input, output);
    if (cost === null) continue;
    costs.set(row.run.threadId, (costs.get(row.run.threadId) ?? 0) + cost);
  }
  return costs;
}

/** What the limits' page shows of it. */
export function spendView(
  db: Database,
  workspaceId: string,
  pricing: Pricing | undefined,
): Pick<AiSettingsView, "spent"> {
  return { spent: monthSpend(db, workspaceId, pricing) };
}

/**
 * At the space's cap, an account billed by use starts no new turn; one already
 * going on is never cut, and a subscription still answers (D-400).
 */
export function requireSpendAllowed(
  deps: {
    db: Database;
    pricing?: Pricing | undefined;
    onNear?:
      | ((workspaceId: string, spent: number, cap: number) => void)
      | undefined;
  },
  runId: string,
  row: ProviderRow,
  now = new Date(),
): void {
  const { db, pricing } = deps;
  const { spendCap, warnSpend } = aiSettingsOf(db, row.workspaceId);
  if (spendCap === null) return;
  const account = accountsOf(db, row.workspaceId).find(
    (one) => one.id === row.id,
  );
  if (!account || isSubscription(account)) return;
  const spent = monthSpend(db, row.workspaceId, pricing, now);
  if (
    warnSpend &&
    spent >= spendCap * warnAt &&
    tellsNear(db, row.workspaceId, now)
  ) {
    deps.onNear?.(row.workspaceId, spent, spendCap);
  }
  if (spent < spendCap) return;
  if (turnStarted(db, runId)) return;
  throw new AppError("SPEND_CAP", "runs:errors.spendCap", {
    params: { cap: String(spendCap) },
  });
}
