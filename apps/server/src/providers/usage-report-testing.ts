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
import { pricingFrom } from "./pricing.ts";

export const pricing = pricingFrom({
  anthropic: {
    models: {
      "claude-sonnet-4": { cost: { input: 3, output: 15 } },
    },
  },
});

/** A time on the workspace's clock: Paris, one hour ahead of UTC in December. */
export const at = (day: number, hour: number, minute = 0) =>
  new Date(Date.UTC(2026, 11, day, hour - 1, minute, 0));

export function addWorkspace(db: Database, now: Date): string {
  const id = newId();
  db.insert(workspace)
    .values({
      id,
      name: "Maison",
      icon: "M",
      locale: "fr",
      timezone: "Europe/Paris",
      createdAt: now,
    })
    .run();
  return id;
}

export function addThread(
  db: Database,
  workspaceId: string,
  now: Date,
): string {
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

export function addRun(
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

export function addProvider(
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
export function addPerson(db: Database, workspaceId: string, now: Date): void {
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

export type Fixture = { ws: string; claude: string; key: string };

export function seed(db: Database, now: Date): Fixture {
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

export const now = at(18, 15, 30);
