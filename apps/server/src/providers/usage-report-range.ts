import {
  runUsageSchema,
  subscriptionPresetSchema,
  type UsageRange,
} from "@felis/shared";
import { and, eq, gte, lte } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { provider, providerSideUsage, run } from "../db/schema.ts";
import type { ModelPrice, Pricing } from "./pricing.ts";
import { addDays, type Civil, dayStart, wallOf } from "./usage-clock.ts";

export type ProviderRow = typeof provider.$inferSelect;

export type RangeInfo = {
  from: Date;
  to: Date;
  buckets: Date[];
  kind: "day" | "month";
  previousFrom: Date;
  months: number;
  timezone: string;
};

export type RunRow = {
  providerId: string;
  model: string;
  agentMemberId: string;
  requesterUserId: string | null;
  usageJson: Record<string, unknown> | null;
  startedAt: Date;
};

export type SideRow = {
  providerId: string;
  model: string | null;
  inputTokens: number;
  outputTokens: number;
  at: Date;
};

export type RunningCost = { total: number; priced: boolean };

export type ProviderStats = { tokens: number; cost: RunningCost };

export type BucketStats = {
  start: Date;
  byProvider: Map<string, { tokens: number; cost: number }>;
};

export type ModelStats = {
  model: string;
  providerId: string;
  tokens: number;
  cost: RunningCost;
};

export type AgentStats = {
  memberId: string;
  tokens: number;
  cost: RunningCost;
  models: Map<string, number>;
};

export type PersonStats = {
  userId: string | null;
  tokens: number;
  cost: RunningCost;
};

export type State = {
  info: RangeInfo;
  pricing: Pricing;
  totals: {
    inputTokens: number;
    outputTokens: number;
    runs: number;
    cost: RunningCost;
  };
  providers: Map<string, ProviderStats>;
  models: Map<string, ModelStats>;
  agents: Map<string, AgentStats>;
  people: Map<string | null, PersonStats>;
  subAgents: { tokens: number; cost: RunningCost };
  buckets: BucketStats[];
  bucketIndex: Map<string, number>;
  heat: number[][];
};

/** The period of a range, its buckets and its days read in the workspace's time zone. */
export function periodOf(
  range: UsageRange,
  now: Date,
  timezone: string,
): RangeInfo {
  const today = wallOf(now, timezone);
  let days: Civil[];
  let kind: "day" | "month" = "day";
  let months: number;
  if (range === "7d" || range === "30d") {
    const count = range === "7d" ? 7 : 30;
    days = Array.from({ length: count }, (_, index) =>
      addDays(today, index + 1 - count),
    );
    months = count / 30;
  } else if (range === "month") {
    days = Array.from({ length: today.day }, (_, index) => ({
      year: today.year,
      month: today.month,
      day: index + 1,
    }));
    months = 1;
  } else {
    days = Array.from({ length: 12 }, (_, index) => {
      const first = new Date(Date.UTC(today.year, today.month - 11 + index, 1));
      return {
        year: first.getUTCFullYear(),
        month: first.getUTCMonth(),
        day: 1,
      };
    });
    kind = "month";
    months = 12;
  }
  const buckets = days.map((day) => dayStart(day, timezone));
  const from = buckets[0] ?? now;
  const duration = now.getTime() - from.getTime();
  return {
    from,
    to: now,
    buckets,
    kind,
    previousFrom: new Date(from.getTime() - duration),
    months,
    timezone,
  };
}

/** The bucket an instant falls in: its day, or its month, on the workspace's clock. */
export function bucketKey(at: Date, info: RangeInfo): string {
  const wall = wallOf(at, info.timezone);
  const month = `${wall.year}-${wall.month}`;
  return info.kind === "month" ? month : `${month}-${wall.day}`;
}

export function usageTokens(usageJson: Record<string, unknown> | null): {
  input: number;
  output: number;
} {
  const parsed = runUsageSchema.safeParse(usageJson ?? {});
  if (!parsed.success) return { input: 0, output: 0 };
  return {
    input: parsed.data.inputTokens ?? 0,
    output: parsed.data.outputTokens ?? 0,
  };
}

export function manualPrice(row: ProviderRow): ModelPrice | null {
  if (row.inputPricePerMillion === null && row.outputPricePerMillion === null) {
    return null;
  }
  return {
    input: row.inputPricePerMillion ?? 0,
    output: row.outputPricePerMillion ?? 0,
  };
}

/** The price typed for the account, else the public one of the model. */
export function priceFor(
  source: ProviderRow,
  model: string | null,
  pricing: Pick<Pricing, "priceOf"> | undefined,
): ModelPrice | null {
  if (model === null) return manualPrice(source);
  return manualPrice(source) ?? pricing?.priceOf(model) ?? null;
}

export function costFor(
  price: ModelPrice | null,
  input: number,
  output: number,
): number | null {
  if (!price) return null;
  return (input * price.input + output * price.output) / 1_000_000;
}

export function addValue(cost: RunningCost, value: number | null): void {
  if (value === null) return;
  cost.total += value;
  cost.priced = true;
}

export function costOf(cost: RunningCost): number | null {
  return cost.priced ? cost.total : null;
}

export function entry<K, V>(map: Map<K, V>, key: K, create: () => V): V {
  let value = map.get(key);
  if (!value) {
    value = create();
    map.set(key, value);
  }
  return value;
}

export function isSubscription(row: ProviderRow): boolean {
  return (
    subscriptionPresetSchema.safeParse(row.preset).success ||
    row.monthlyPrice !== null
  );
}

export function selectRuns(
  db: Database,
  workspaceId: string,
  since: Date,
  until: Date,
): RunRow[] {
  return db
    .select({
      providerId: run.providerId,
      model: run.model,
      agentMemberId: run.agentMemberId,
      requesterUserId: run.requesterUserId,
      usageJson: run.usageJson,
      startedAt: run.startedAt,
    })
    .from(run)
    .innerJoin(provider, eq(provider.id, run.providerId))
    .where(
      and(
        eq(provider.workspaceId, workspaceId),
        gte(run.startedAt, since),
        lte(run.startedAt, until),
      ),
    )
    .all();
}

export function selectSideUsage(
  db: Database,
  workspaceId: string,
  since: Date,
  until: Date,
): SideRow[] {
  return db
    .select({
      providerId: providerSideUsage.providerId,
      model: providerSideUsage.model,
      inputTokens: providerSideUsage.inputTokens,
      outputTokens: providerSideUsage.outputTokens,
      at: providerSideUsage.at,
    })
    .from(providerSideUsage)
    .innerJoin(provider, eq(provider.id, providerSideUsage.providerId))
    .where(
      and(
        eq(provider.workspaceId, workspaceId),
        gte(providerSideUsage.at, since),
        lte(providerSideUsage.at, until),
      ),
    )
    .all();
}

export function tokensBetween(
  runs: RunRow[],
  sides: SideRow[],
  start: Date,
  end: Date,
): number {
  let tokens = 0;
  for (const row of runs) {
    if (row.startedAt < start || row.startedAt >= end) continue;
    const { input, output } = usageTokens(row.usageJson);
    tokens += input + output;
  }
  for (const row of sides) {
    if (row.at >= start && row.at < end) {
      tokens += row.inputTokens + row.outputTokens;
    }
  }
  return tokens;
}
