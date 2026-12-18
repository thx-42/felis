import {
  type UsageRange,
  type UsageReport,
  usageReportSchema,
} from "@felis/shared";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { member, provider } from "../db/schema.ts";
import { workspaceTimezone } from "../db/workspace-timezone.ts";
import type { Pricing } from "./pricing.ts";
import { wallOf } from "./usage-clock.ts";
import {
  addValue,
  bucketKey,
  costFor,
  costOf,
  entry,
  manualPrice,
  type ProviderRow,
  type ProviderStats,
  periodOf,
  type RangeInfo,
  type RunRow,
  type SideRow,
  type State,
  selectRuns,
  selectSideUsage,
  tokensBetween,
  usageTokens,
} from "./usage-report-range.ts";
import {
  agentsOf,
  bucketsOf,
  modelsOf,
  paidOf,
  peopleOf,
  providerRowsOf,
} from "./usage-report-rows.ts";

function newState(info: RangeInfo, pricing: Pricing): State {
  const buckets = info.buckets.map((start) => ({
    start,
    byProvider: new Map<string, { tokens: number; cost: number }>(),
  }));
  return {
    info,
    pricing,
    totals: {
      inputTokens: 0,
      outputTokens: 0,
      runs: 0,
      cost: { total: 0, priced: false },
    },
    providers: new Map(),
    models: new Map(),
    agents: new Map(),
    people: new Map(),
    subAgents: { tokens: 0, cost: { total: 0, priced: false } },
    buckets,
    bucketIndex: new Map(
      buckets.map((bucket, index) => [bucketKey(bucket.start, info), index]),
    ),
    heat: Array.from({ length: 7 }, () => Array<number>(24).fill(0)),
  };
}

function addHeat(state: State, at: Date, tokens: number): void {
  const { weekday, hour } = wallOf(at, state.info.timezone);
  const row = state.heat[weekday];
  if (row) row[hour] = (row[hour] ?? 0) + tokens;
}

function addToBucket(
  state: State,
  providerId: string,
  at: Date,
  tokens: number,
  cost: number | null,
): void {
  if (tokens === 0) return;
  const index = state.bucketIndex.get(bucketKey(at, state.info));
  if (index === undefined) return;
  const bucket = state.buckets[index];
  if (!bucket) return;
  const current = entry(bucket.byProvider, providerId, () => ({
    tokens: 0,
    cost: 0,
  }));
  current.tokens += tokens;
  current.cost += cost ?? 0;
}

function providerStats(state: State, providerId: string): ProviderStats {
  return entry(state.providers, providerId, () => ({
    tokens: 0,
    cost: { total: 0, priced: false },
  }));
}

function addRun(state: State, row: RunRow, source: ProviderRow): void {
  const { input, output } = usageTokens(row.usageJson);
  const tokens = input + output;
  const price = manualPrice(source) ?? state.pricing.priceOf(row.model);
  const cost = costFor(price, input, output);
  state.totals.runs += 1;
  state.totals.inputTokens += input;
  state.totals.outputTokens += output;
  addValue(state.totals.cost, cost);
  const byProvider = providerStats(state, row.providerId);
  byProvider.tokens += tokens;
  addValue(byProvider.cost, cost);
  addToBucket(state, row.providerId, row.startedAt, tokens, cost);
  const modelKey = JSON.stringify([row.providerId, row.model]);
  const model = entry(state.models, modelKey, () => ({
    model: row.model,
    providerId: row.providerId,
    tokens: 0,
    cost: { total: 0, priced: false },
  }));
  model.tokens += tokens;
  addValue(model.cost, cost);
  const agent = entry(state.agents, row.agentMemberId, () => ({
    memberId: row.agentMemberId,
    tokens: 0,
    cost: { total: 0, priced: false },
    models: new Map<string, number>(),
  }));
  agent.tokens += tokens;
  addValue(agent.cost, cost);
  agent.models.set(row.model, (agent.models.get(row.model) ?? 0) + tokens);
  const person = entry(state.people, row.requesterUserId, () => ({
    userId: row.requesterUserId,
    tokens: 0,
    cost: { total: 0, priced: false },
  }));
  person.tokens += tokens;
  addValue(person.cost, cost);
  addHeat(state, row.startedAt, tokens);
}

function addSide(state: State, row: SideRow, source: ProviderRow): void {
  const tokens = row.inputTokens + row.outputTokens;
  const cost = costFor(manualPrice(source), row.inputTokens, row.outputTokens);
  state.totals.inputTokens += row.inputTokens;
  state.totals.outputTokens += row.outputTokens;
  addValue(state.totals.cost, cost);
  const byProvider = providerStats(state, row.providerId);
  byProvider.tokens += tokens;
  addValue(byProvider.cost, cost);
  addToBucket(state, row.providerId, row.at, tokens, cost);
  state.subAgents.tokens += tokens;
  addValue(state.subAgents.cost, cost);
}

/**
 * A workspace's accounts; one lent from someone's own space costs what its
 * owner said it costs, since the workspace has nowhere to say it.
 */
function accountsOf(db: Database, workspaceId: string): ProviderRow[] {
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

function membersOfUsers(db: Database, workspaceId: string) {
  const rows = db
    .select({ id: member.id, userId: member.userId })
    .from(member)
    .where(and(eq(member.workspaceId, workspaceId), isNotNull(member.userId)))
    .all();
  return new Map(rows.map((row) => [row.userId ?? "", row.id]));
}

export function usageReport(
  db: Database,
  workspaceId: string,
  range: UsageRange,
  pricing: Pricing,
  now = new Date(),
): UsageReport {
  const info = periodOf(range, now, workspaceTimezone(db, workspaceId));
  const providers = accountsOf(db, workspaceId);
  const byId = new Map(providers.map((row) => [row.id, row]));
  const runs = selectRuns(db, workspaceId, info.previousFrom, now);
  const sides = selectSideUsage(db, workspaceId, info.previousFrom, now);
  const previousTokens = tokensBetween(
    runs,
    sides,
    info.previousFrom,
    info.from,
  );
  const state = newState(info, pricing);
  const inPeriod = (at: Date) => at >= info.from && at <= now;
  for (const row of runs) {
    if (!inPeriod(row.startedAt)) continue;
    const source = byId.get(row.providerId);
    if (source) addRun(state, row, source);
  }
  for (const row of sides) {
    if (!inPeriod(row.at)) continue;
    const source = byId.get(row.providerId);
    if (source) addSide(state, row, source);
  }
  return usageReportSchema.parse({
    range,
    timezone: info.timezone,
    from: info.from.toISOString(),
    to: info.to.toISOString(),
    totals: {
      tokens: state.totals.inputTokens + state.totals.outputTokens,
      inputTokens: state.totals.inputTokens,
      outputTokens: state.totals.outputTokens,
      cost: costOf(state.totals.cost),
      runs: state.totals.runs,
    },
    previousTokens,
    paid: paidOf(providers, state),
    providers: providerRowsOf(providers, state),
    buckets: bucketsOf(state),
    models: modelsOf(state),
    agents: agentsOf(state),
    subAgents: {
      tokens: state.subAgents.tokens,
      cost: costOf(state.subAgents.cost),
    },
    people: peopleOf(state, membersOfUsers(db, workspaceId)),
    heat: state.heat,
  });
}
