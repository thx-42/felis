import { afterEach, beforeEach, expect, test } from "vitest";
import { newId } from "../db/id.ts";
import { createTestDatabase } from "../db/testing.ts";
import { usageReport } from "./usage-report.ts";
import {
  addProvider,
  addWorkspace,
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
