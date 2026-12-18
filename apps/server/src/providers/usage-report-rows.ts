import { providerPresetSchema, type UsageReport } from "@felis/shared";
import {
  costOf,
  isSubscription,
  type ProviderRow,
  type State,
} from "./usage-report-range.ts";

function byTokensDesc<T extends { tokens: number }>(rows: T[]): T[] {
  return rows.sort((a, b) => b.tokens - a.tokens);
}

export function providerRowsOf(
  providers: ProviderRow[],
  state: State,
): UsageReport["providers"] {
  return providers.map((row) => {
    const stats = state.providers.get(row.id);
    return {
      providerId: row.id,
      name: row.name,
      preset: providerPresetSchema.parse(row.preset),
      subscription: isSubscription(row),
      tokens: stats?.tokens ?? 0,
      cost: stats ? costOf(stats.cost) : null,
      monthlyPrice: row.monthlyPrice,
    };
  });
}

/** Subscriptions at their share of the period's price, plus what the keys cost. */
export function paidOf(
  providers: ProviderRow[],
  state: State,
  shares: Map<string, number>,
): number | null {
  let paid = 0;
  for (const row of providers) {
    if (isSubscription(row)) {
      if (row.monthlyPrice === null) return null;
      paid += row.monthlyPrice * state.info.months * (shares.get(row.id) ?? 1);
    } else {
      paid += state.providers.get(row.id)?.cost.total ?? 0;
    }
  }
  return paid;
}

export function modelsOf(state: State): UsageReport["models"] {
  return byTokensDesc(
    [...state.models.values()].map((row) => ({
      model: row.model,
      providerId: row.providerId,
      tokens: row.tokens,
      cost: costOf(row.cost),
    })),
  );
}

function topModel(models: Map<string, number>): string {
  let best = "";
  let bestTokens = -1;
  for (const [model, tokens] of models) {
    if (tokens > bestTokens || (tokens === bestTokens && model < best)) {
      best = model;
      bestTokens = tokens;
    }
  }
  return best;
}

export function agentsOf(state: State): UsageReport["agents"] {
  return byTokensDesc(
    [...state.agents.values()].map((row) => ({
      memberId: row.memberId,
      tokens: row.tokens,
      cost: costOf(row.cost),
      topModel: topModel(row.models),
    })),
  );
}

/** Ranks the people by their workspace member, since the web knows members, not users. */
export function peopleOf(
  state: State,
  memberOfUser: Map<string, string>,
): UsageReport["people"] {
  return byTokensDesc(
    [...state.people.values()].map((row) => ({
      memberId:
        row.userId === null
          ? null
          : (memberOfUser.get(row.userId) ?? row.userId),
      tokens: row.tokens,
      cost: costOf(row.cost),
    })),
  );
}

export function bucketsOf(state: State): UsageReport["buckets"] {
  return state.buckets.map((bucket) => ({
    start: bucket.start.toISOString(),
    byProvider: Object.fromEntries(
      [...bucket.byProvider].map(([id, value]) => [
        id,
        { tokens: value.tokens, cost: value.cost },
      ]),
    ),
  }));
}
