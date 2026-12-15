import type { Machine, VmUsage } from "@felis/shared";
import { expect, test } from "vitest";
import {
  capBar,
  machineRemoval,
  removalConfirmed,
  totalCost,
  vmHoursRows,
} from "./vm-hours-model.ts";

const usage: VmUsage = {
  month: "2026-12",
  machines: [
    {
      machineId: "m1",
      name: "build",
      hours: 4.26,
      cost: 0.12,
      currency: "EUR",
      state: "asleep",
      sleepAfterHours: 24,
    },
    {
      machineId: null,
      name: "old",
      hours: 27,
      cost: null,
      currency: null,
      state: null,
      sleepAfterHours: null,
    },
  ],
  hours: 31.26,
  costs: [
    { currency: "EUR", amount: 0.12 },
    { currency: "USD", amount: 3.1 },
  ],
  cap: 80,
};

test("each machine's hours and cost, most hours first, an asleep one with its delay", () => {
  expect(vmHoursRows(usage, "fr")).toEqual([
    {
      key: "gone:old:",
      name: "old",
      hours: "27",
      cost: null,
      asleepAfter: null,
      gone: true,
    },
    {
      key: "m1:EUR",
      name: "build",
      hours: "4,3",
      cost: "0,12 €",
      asleepAfter: 24,
      gone: false,
    },
  ]);
});

test("the month's cost adds one amount per currency", () => {
  expect(totalCost(usage, "en")).toBe("€0.12 + $3.10");
  expect(totalCost({ ...usage, costs: [] }, "en")).toBeNull();
});

test("the cap's bar is the share used, full once reached, absent without a cap", () => {
  expect(capBar({ hours: 20, cap: 80 })).toEqual({
    share: 25,
    reached: false,
  });
  expect(capBar({ hours: 90, cap: 80 })).toEqual({
    share: 100,
    reached: true,
  });
  expect(capBar({ hours: 5, cap: null })).toBeNull();
});

const machine = (patch: Partial<Machine>): Machine => ({
  id: "m1",
  name: "build-1",
  kind: "ssh",
  state: "online",
  description: null,
  usage: null,
  host: "203.0.113.4",
  port: 22,
  username: "felis",
  hostKeyFingerprint: null,
  workspaceId: "w1",
  reservedMemoryBytes: 0,
  vmAccountId: null,
  vmKind: null,
  updatedAt: "2026-12-08T10:00:00.000Z",
  ...patch,
});

test("a provider's server needs its name typed back; this server is never removed", () => {
  const rented = machine({ vmAccountId: "a1", vmKind: "hetzner" });
  expect(machineRemoval(rented)).toBe("typed");
  expect(removalConfirmed(rented, "build")).toBe(false);
  expect(removalConfirmed(rented, " build-1 ")).toBe(true);

  expect(machineRemoval(machine({}))).toBe("plain");
  expect(removalConfirmed(machine({}), "")).toBe(true);

  const local = machine({ id: "local", kind: "local" });
  expect(machineRemoval(local)).toBe("none");
  expect(removalConfirmed(local, "build-1")).toBe(false);
});

test("a machine billed in two currencies keeps two distinct lines", () => {
  const first = usage.machines[0];
  if (!first) throw new Error("fixture");
  const twice = { ...usage, machines: [first, { ...first, currency: "USD" }] };
  const keys = vmHoursRows(twice, "fr").map((row) => row.key);
  expect(new Set(keys).size).toBe(2);
});
