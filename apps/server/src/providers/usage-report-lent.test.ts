import { afterEach, beforeEach, expect, test } from "vitest";
import { newId } from "../db/id.ts";
import { createTestDatabase } from "../db/testing.ts";
import { usageReport } from "./usage-report.ts";
import {
  addProvider,
  addRun,
  addThread,
  addWorkspace,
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

/** ChatGPT Plus at $20 a month, kept in one's own space and lent to the workspace. */
function lendChatgpt() {
  const { db } = database;
  const space = addWorkspace(db, now);
  const [source, lent] = [newId(), newId()];
  addProvider(db, source, space, "chatgpt", "ChatGPT Plus", { monthly: 20 });
  addProvider(db, lent, fixture.ws, "chatgpt", "ChatGPT Plus", {
    lent: source,
  });
  const use = (workspaceId: string, providerId: string, tokens: number) =>
    addRun(
      db,
      addThread(db, workspaceId, now),
      providerId,
      "gpt-5",
      "m9",
      null,
      at(10, 9),
      tokens,
      0,
    );
  return { space, source, lent, use };
}

test("a lent subscription takes its owner's price, and stays theirs while unused", () => {
  const { lent } = lendChatgpt();
  const report = usageReport(database.db, fixture.ws, "month", pricing, now);
  const row = report.providers.find((p) => p.providerId === lent);
  expect(row?.monthlyPrice).toBe(20);
  // Claude Max and the key only: nothing ran on ChatGPT here or elsewhere.
  expect(report.paid).toBeCloseTo(200 + 0.28);
});

test("a shared subscription's price is split by where its tokens went, never twice", () => {
  const { space, source, lent, use } = lendChatgpt();
  use(space, source, 300_000);
  use(fixture.ws, lent, 100_000);
  const here = usageReport(database.db, fixture.ws, "month", pricing, now);
  const there = usageReport(database.db, space, "month", pricing, now);
  expect(here.paid).toBeCloseTo(200 + 0.28 + 5);
  expect(there.paid).toBeCloseTo(15);
});
