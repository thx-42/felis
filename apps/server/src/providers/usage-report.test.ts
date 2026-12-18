import { afterEach, beforeEach, expect, test } from "vitest";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import {
  channel,
  member,
  provider,
  providerSideUsage,
  run,
  thread,
  user,
  workspace,
} from "../db/schema.ts";
import { createTestDatabase } from "../db/testing.ts";
import { pricingFrom } from "./pricing.ts";
import { usageReport } from "./usage-report.ts";

const pricing = pricingFrom({
  anthropic: {
    models: {
      "claude-sonnet-4": { cost: { input: 3, output: 15 } },
    },
  },
});

const at = (day: number, hour: number, minute = 0) =>
  new Date(2026, 11, day, hour, minute, 0);

function addWorkspace(db: Database, now: Date): string {
  const id = newId();
  db.insert(workspace)
    .values({
      id,
      name: "Maison",
      icon: "M",
      locale: "fr",
      timezone: "UTC",
      createdAt: now,
    })
    .run();
  return id;
}

function addThread(db: Database, workspaceId: string, now: Date): string {
  const channelId = newId();
  db.insert(channel)
    .values({ id: channelId, workspaceId, kind: "room", name: "general" })
    .run();
  const id = newId();
  db.insert(thread)
    .values({
      id,
      channelId,
      title: "general",
      createdByMemberId: "m",
      createdAt: now,
    })
    .run();
  return id;
}

function addRun(
  db: Database,
  threadId: string,
  providerId: string,
  model: string,
  agentMemberId: string,
  requesterUserId: string | null,
  startedAt: Date,
  inputTokens: number,
  outputTokens: number,
): void {
  db.insert(run)
    .values({
      id: newId(),
      threadId,
      agentMemberId,
      status: "done",
      providerId,
      model,
      usageJson: { inputTokens, outputTokens },
      requesterUserId,
      startedAt,
    })
    .run();
}

function addProvider(
  db: Database,
  id: string,
  workspaceId: string,
  preset: string,
  name: string,
  prices: {
    input?: number;
    output?: number;
    monthly?: number;
    lent?: string;
  } = {},
): void {
  db.insert(provider)
    .values({
      id,
      workspaceId,
      preset,
      name,
      baseUrl: "",
      lentFromId: prices.lent ?? null,
      inputPricePerMillion: prices.input ?? null,
      outputPricePerMillion: prices.output ?? null,
      monthlyPrice: prices.monthly ?? null,
    })
    .run();
}

/** User u1, member h1 of the workspace. */
function addPerson(db: Database, workspaceId: string, now: Date): void {
  db.insert(user)
    .values({
      id: "u1",
      name: "Teo",
      email: "teo@example.com",
      handle: "teo",
      createdAt: now,
      updatedAt: now,
    })
    .run();
  db.insert(member)
    .values({ id: "h1", workspaceId, userId: "u1", role: "owner" })
    .run();
}

type Fixture = { ws: string; claude: string; key: string };

function seed(db: Database, now: Date): Fixture {
  const ws = addWorkspace(db, now);
  const otherWs = addWorkspace(db, now);
  const threadId = addThread(db, ws, now);
  addPerson(db, ws, now);
  const otherThread = addThread(db, otherWs, now);
  const [claude, key, other] = [newId(), newId(), newId()];
  addProvider(db, claude, ws, "claude", "Claude Max", { monthly: 200 });
  addProvider(db, other, otherWs, "openai", "Other", { input: 1, output: 1 });
  addProvider(db, key, ws, "deepseek", "DeepSeek", {
    input: 0.5,
    output: 1,
    lent: other,
  });
  const add = (
    p: string,
    model: string,
    agent: string,
    requester: string | null,
    date: Date,
    input: number,
    output: number,
  ) => addRun(db, threadId, p, model, agent, requester, date, input, output);
  add(claude, "claude-sonnet-4", "m1", "u1", at(8, 10), 30_000, 20_000);
  add(claude, "unknown-model", "m2", null, at(14, 8), 10_000, 0);
  add(
    claude,
    "claude-sonnet-4",
    "m1",
    "u1",
    at(15, 10, 15),
    1_000_000,
    100_000,
  );
  add(key, "deepseek-chat", "m1", null, at(16, 14, 5), 100_000, 50_000);
  add(key, "deepseek-chat", "m2", "u2", at(17, 9, 20), 300_000, 0);
  add(claude, "claude-sonnet-4", "m2", "u2", at(17, 18, 45), 200_000, 20_000);
  addRun(
    db,
    otherThread,
    other,
    "gpt-x",
    "m-other",
    "u1",
    at(15, 11),
    9_000_000,
    0,
  );
  db.insert(providerSideUsage)
    .values({
      id: newId(),
      providerId: key,
      inputTokens: 50_000,
      outputTokens: 5_000,
      at: at(16, 12),
    })
    .run();
  return { ws, claude, key };
}

const now = at(18, 15, 30);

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
  expect(year.buckets[0]?.start).toBe(new Date(2026, 0, 1).toISOString());
});

test("a subscription lent from someone's own space costs its owner's price", () => {
  const { db } = database;
  const space = addWorkspace(db, now);
  const [source, lent] = [newId(), newId()];
  addProvider(db, source, space, "chatgpt", "ChatGPT Plus", { monthly: 20 });
  addProvider(db, lent, fixture.ws, "chatgpt", "ChatGPT Plus", {
    lent: source,
  });
  const report = usageReport(db, fixture.ws, "month", pricing, now);
  expect(
    report.providers.find((p) => p.providerId === lent)?.monthlyPrice,
  ).toBe(20);
  expect(report.paid).toBeCloseTo(200 + 20 + 0.28);
});
