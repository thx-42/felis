import { afterEach, beforeEach, expect, test } from "vitest";
import { createTestDatabase } from "../db/testing.ts";
import { usageReport } from "./usage-report.ts";
import {
  at,
  type Fixture,
  now,
  pricing,
  seed,
} from "./usage-report-testing.ts";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let fixture: Fixture;

beforeEach(async () => {
  database = await createTestDatabase();
  fixture = seed(database.db, now);
});

afterEach(() => database.cleanup());

test("totals, previous period and paid include sides but no other workspace", () => {
  const report = usageReport(database.db, fixture.ws, "7d", pricing, now);
  expect(report.from).toBe(at(12, 0).toISOString());
  expect(report.previousTokens).toBe(50_000);
  expect(report.totals).toMatchObject({
    tokens: 1_835_000,
    inputTokens: 1_660_000,
    outputTokens: 175_000,
    runs: 5,
  });
  expect(report.totals.cost).toBeCloseTo(5.68);
  expect(report.paid).toBeCloseTo((200 * 7) / 30 + 0.28);
});

test("breaks down by provider, day, model and agent", () => {
  const report = usageReport(database.db, fixture.ws, "7d", pricing, now);
  const claude = report.providers.find(
    (row) => row.providerId === fixture.claude,
  );
  expect(claude).toMatchObject({
    name: "Claude Max",
    preset: "claude",
    subscription: true,
    tokens: 1_330_000,
    monthlyPrice: 200,
  });
  expect(claude?.cost).toBeCloseTo(5.4);
  const key = report.providers.find((row) => row.providerId === fixture.key);
  expect(key).toMatchObject({
    name: "DeepSeek",
    preset: "deepseek",
    subscription: false,
    tokens: 505_000,
    monthlyPrice: null,
  });
  expect(key?.cost).toBeCloseTo(0.28);
  expect(report.buckets).toHaveLength(7);
  const day = report.buckets[4];
  expect(day?.start).toBe(at(16, 0).toISOString());
  expect(Object.keys(day?.byProvider ?? {})).toEqual([fixture.key]);
  expect(day?.byProvider[fixture.key]?.tokens).toBe(205_000);
  expect(day?.byProvider[fixture.key]?.cost).toBeCloseTo(0.13);
  expect(
    report.models.map((row) => [row.model, row.providerId, row.tokens]),
  ).toEqual([
    ["claude-sonnet-4", fixture.claude, 1_320_000],
    ["deepseek-chat", fixture.key, 450_000],
    ["unknown-model", fixture.claude, 10_000],
  ]);
  expect(report.models[0]?.cost).toBeCloseTo(5.4);
  expect(report.models[1]?.cost).toBeCloseTo(0.25);
  expect(report.models[2]?.cost).toBeNull();
  expect(
    report.agents.map((row) => [row.memberId, row.tokens, row.topModel]),
  ).toEqual([
    ["m1", 1_250_000, "claude-sonnet-4"],
    ["m2", 530_000, "deepseek-chat"],
  ]);
  expect(report.agents[0]?.cost).toBeCloseTo(4.6);
  expect(report.agents[1]?.cost).toBeCloseTo(1.05);
});

test("reports people, sub-agents, heat and the other ranges", () => {
  const report = usageReport(database.db, fixture.ws, "7d", pricing, now);
  // u1 is member h1; u2 left the workspace and keeps an id no member has.
  expect(report.people.map((row) => [row.memberId, row.tokens])).toEqual([
    ["h1", 1_100_000],
    ["u2", 520_000],
    [null, 160_000],
  ]);
  expect(report.people[2]?.cost).toBeCloseTo(0.1);
  expect(report.subAgents.tokens).toBe(55_000);
  expect(report.subAgents.cost).toBeCloseTo(0.03);
  expect(report.heat[2]?.[14]).toBe(150_000);
  expect(report.heat[3]?.[9]).toBe(300_000);
  const year = usageReport(database.db, fixture.ws, "year", pricing, now);
  expect(year.buckets).toHaveLength(12);
  expect(year.buckets[0]?.start).toBe("2025-12-31T23:00:00.000Z");
});
