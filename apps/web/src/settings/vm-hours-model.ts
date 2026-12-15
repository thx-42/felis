import type { Machine, VmUsage } from "@felis/shared";

/** "31", "4,5": hours at most to the tenth, in the reader's format. */
export function hoursText(hours: number, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(
    hours,
  );
}

export function moneyText(
  amount: number,
  currency: string,
  locale: string,
): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export type VmHoursRow = {
  key: string;
  name: string;
  hours: string;
  /** Null when no price was known for the machine. */
  cost: string | null;
  /** The sleep delay of an asleep machine, to say when it slept; null when awake or gone. */
  asleepAfter: number | null;
  /** The machine was deleted: its hours still count. */
  gone: boolean;
};

/** One line per machine of the month, most hours first. */
export function vmHoursRows(usage: VmUsage, locale: string): VmHoursRow[] {
  return [...usage.machines]
    .sort((left, right) => right.hours - left.hours)
    .map((entry) => ({
      // A machine billed in two currencies has two lines.
      key: `${entry.machineId ?? `gone:${entry.name}`}:${entry.currency ?? ""}`,
      name: entry.name,
      hours: hoursText(entry.hours, locale),
      cost:
        entry.cost === null || entry.currency === null
          ? null
          : moneyText(entry.cost, entry.currency, locale),
      asleepAfter:
        entry.state === "asleep" ? (entry.sleepAfterHours ?? null) : null,
      gone: entry.machineId === null,
    }));
}

/** "12,40 € + 3,10 $": the month's estimated cost, one amount per currency. */
export function totalCost(usage: VmUsage, locale: string): string | null {
  if (usage.costs.length === 0) return null;
  return usage.costs
    .map((entry) => moneyText(entry.amount, entry.currency, locale))
    .join(" + ");
}

/** The share of the monthly cap used, as a bar's width; null without a cap. */
export function capBar(
  usage: Pick<VmUsage, "hours" | "cap">,
): { share: number; reached: boolean } | null {
  if (usage.cap === null) return null;
  return {
    share: Math.min(100, (usage.hours / usage.cap) * 100),
    reached: usage.hours >= usage.cap,
  };
}

/** Only "this server" stays; a provider's server is destroyed at its provider. */
export function machineRemoval(machine: Machine): "none" | "plain" | "typed" {
  if (machine.kind === "local") return "none";
  return machine.vmKind === "hetzner" || machine.vmKind === "digitalocean"
    ? "typed"
    : "plain";
}

/** A provider's server needs its name typed back; another machine does not. */
export function removalConfirmed(machine: Machine, typed: string): boolean {
  const removal = machineRemoval(machine);
  if (removal === "none") return false;
  return removal === "plain" || typed.trim() === machine.name;
}
