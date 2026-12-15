import type { VmMachineHours, VmUsage } from "@felis/shared";
import { and, eq, gt, isNull, lt, or } from "drizzle-orm";
import type { Database } from "../../db/database.ts";
import { newId } from "../../db/id.ts";
import { machine, vmAccount, vmRun } from "../../db/schema.ts";
import { AppError } from "../../errors.ts";
import { workspaceLimitsOf } from "../../projects/workspace-limits.ts";

const hourMs = 3_600_000;

type Month = { label: string; from: Date; to: Date };

/** A calendar month at the server's time (as the token caps, D-159). */
export function monthOf(now: Date, label?: string): Month {
  const match = label === undefined ? null : /^(\d{4})-(\d{2})$/.exec(label);
  const year = match ? Number(match[1]) : now.getFullYear();
  const month = match ? Number(match[2]) - 1 : now.getMonth();
  const from = new Date(year, month, 1);
  const to = new Date(year, month + 1, 1);
  const text = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, "0")}`;
  return { label: text, from, to };
}

/**
 * Begins a stretch of billed running for a provider's machine, with its
 * price now; nothing when one is already open.
 */
export function openRun(db: Database, machineId: string, now: Date): void {
  const open = db
    .select({ id: vmRun.id })
    .from(vmRun)
    .where(and(eq(vmRun.machineId, machineId), isNull(vmRun.endedAt)))
    .get();
  if (open) return;
  const row = db.select().from(machine).where(eq(machine.id, machineId)).get();
  if (!row?.workspaceId) return;
  db.insert(vmRun)
    .values({
      id: newId(),
      workspaceId: row.workspaceId,
      machineId,
      machineName: row.name,
      hourlyPrice: row.hourlyPrice,
      currency: row.currency,
      startedAt: now,
    })
    .run();
}

/** Ends the machine's open stretch, if any: it no longer runs. */
export function closeRun(db: Database, machineId: string, now: Date): void {
  db.update(vmRun)
    .set({ endedAt: now })
    .where(and(eq(vmRun.machineId, machineId), isNull(vmRun.endedAt)))
    .run();
}

/** When the machine's open stretch began, if it runs. */
export function runningSince(
  db: Database,
  machineId: string,
): Date | undefined {
  return db
    .select({ startedAt: vmRun.startedAt })
    .from(vmRun)
    .where(and(eq(vmRun.machineId, machineId), isNull(vmRun.endedAt)))
    .get()?.startedAt;
}

/** A machine's state now, and its account's sleep delay when it sleeps (D-165). */
function machineNow(
  db: Database,
  machineId: string | null,
): Pick<VmMachineHours, "state" | "sleepAfterHours"> {
  const row = db
    .select({ state: machine.state, account: vmAccount })
    .from(machine)
    .leftJoin(vmAccount, eq(machine.vmAccountId, vmAccount.id))
    .where(eq(machine.id, machineId ?? ""))
    .get();
  const sleeps = row?.account && row.account.kind !== "boat";
  return {
    state: row?.state ?? null,
    sleepAfterHours: sleeps ? (row.account?.sleepAfterHours ?? null) : null,
  };
}

const rounded = (value: number) => Math.round(value * 100) / 100;

/** Each machine's hours within the month, and their cost at each stretch's price. */
function machineHours(
  db: Database,
  workspaceId: string,
  month: Month,
  now: Date,
): VmMachineHours[] {
  const runs = db
    .select()
    .from(vmRun)
    .where(
      and(
        eq(vmRun.workspaceId, workspaceId),
        lt(vmRun.startedAt, month.to),
        or(isNull(vmRun.endedAt), gt(vmRun.endedAt, month.from)),
      ),
    )
    .all();
  const byMachine = new Map<string, VmMachineHours>();
  for (const run of runs) {
    const end = Math.min((run.endedAt ?? now).getTime(), month.to.getTime());
    const start = Math.max(run.startedAt.getTime(), month.from.getTime());
    const hours = Math.max(0, end - start) / hourMs;
    // One line per currency: 1 EUR and 1 USD never add up to 2 of either.
    const key = `${run.machineId ?? `gone:${run.machineName}`}\u0000${run.currency ?? ""}`;
    const entry = byMachine.get(key) ?? {
      machineId: run.machineId,
      name: run.machineName,
      hours: 0,
      cost: run.hourlyPrice === null ? null : 0,
      currency: run.currency,
      ...machineNow(db, run.machineId),
    };
    entry.hours += hours;
    if (entry.cost !== null && run.hourlyPrice !== null) {
      entry.cost += hours * run.hourlyPrice;
    }
    byMachine.set(key, entry);
  }
  return [...byMachine.values()].map((entry) => ({
    ...entry,
    hours: rounded(entry.hours),
    cost: entry.cost === null ? null : rounded(entry.cost),
  }));
}

/** A workspace's provider hours in a month, by machine, with the cap. */
export function vmUsageOf(
  db: Database,
  workspaceId: string,
  now: Date,
  label?: string,
): VmUsage {
  const month = monthOf(now, label);
  const machines = machineHours(db, workspaceId, month, now);
  const costs = new Map<string, number>();
  for (const entry of machines) {
    if (entry.cost === null || entry.currency === null) continue;
    costs.set(entry.currency, (costs.get(entry.currency) ?? 0) + entry.cost);
  }
  return {
    month: month.label,
    machines,
    hours: rounded(machines.reduce((sum, entry) => sum + entry.hours, 0)),
    costs: [...costs].map(([currency, amount]) => ({
      currency,
      amount: rounded(amount),
    })),
    cap: workspaceLimitsOf(db, workspaceId).vmHours ?? null,
  };
}

/**
 * Refuses to start or wake a provider's machine once the workspace's hours
 * of the month reach its cap (D-138), saying the cap and where to raise it.
 */
export function requireVmHours(
  db: Database,
  workspaceId: string,
  now: Date,
): void {
  const usage = vmUsageOf(db, workspaceId, now);
  if (usage.cap === null || usage.hours < usage.cap) return;
  throw new AppError("VM_HOURS_CAP", "projects:errors.vmHoursCap", {
    params: { limit: String(usage.cap), used: String(usage.hours) },
  });
}

/** The cap of the workspace a provider's machine bills, before starting on it. */
export function requireVmHoursOn(
  db: Database,
  machineId: string,
  now: Date,
): void {
  const row = db
    .select({ account: machine.vmAccountId, workspaceId: machine.workspaceId })
    .from(machine)
    .where(eq(machine.id, machineId))
    .get();
  if (!row?.account || !row.workspaceId) return;
  requireVmHours(db, row.workspaceId, now);
}
