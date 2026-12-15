import { afterEach, expect, test } from "vitest";
import { vmRun, workspace } from "../../db/schema.ts";
import { createTestDatabase } from "../../db/testing.ts";
import { vmUsageOf } from "./vm-hours.ts";

let cleanup: () => Promise<void> = async () => undefined;
afterEach(() => cleanup());

test("runs of deleted machines in two currencies keep two totals", async () => {
  const database = await createTestDatabase();
  cleanup = database.cleanup;
  const { db } = database;
  db.insert(workspace)
    .values({
      id: "ws",
      name: "Maison",
      icon: "M",
      locale: "fr",
      timezone: "UTC",
      createdAt: new Date(),
    })
    .run();
  const ran = (id: string, currency: string) =>
    db
      .insert(vmRun)
      .values({
        id,
        workspaceId: "ws",
        machineId: null,
        machineName: "atelier",
        hourlyPrice: 1,
        currency,
        startedAt: new Date("2026-12-01T10:00:00Z"),
        endedAt: new Date("2026-12-01T11:00:00Z"),
      })
      .run();
  ran("r1", "EUR");
  ran("r2", "USD");
  const usage = vmUsageOf(db, "ws", new Date("2026-12-15T00:00:00Z"));
  expect(usage.costs).toEqual([
    { currency: "EUR", amount: 1 },
    { currency: "USD", amount: 1 },
  ]);
  expect(usage.machines.map((one) => one.currency)).toEqual(["EUR", "USD"]);
});
