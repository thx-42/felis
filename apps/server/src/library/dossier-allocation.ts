import type { DossierEntry } from "@felis/shared";

const stepKinds = ["received", "complete", "requested", "approved"] as const;
const extraKinds = ["rework", "delivery"] as const;

export type Settlement = "explicit" | "assumed" | "open" | "unresolved";

export type SplitCycle = { events: DossierEntry[]; settlement: Settlement };

export type SplitDossier = {
  cycles: SplitCycle[];
  /** Rework or delivery steps that cannot be attributed to one invoice. */
  shared: DossierEntry[];
};

type Open = {
  invoice: DossierEntry;
  left: number;
  paidBy: DossierEntry | null;
  settlement: Settlement;
};

function byDate(left: DossierEntry, right: DossierEntry): number {
  if (left.date !== right.date) return left.date < right.date ? -1 : 1;
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
}

function rawReference(entry: DossierEntry): string {
  return entry.reference.trim().replace(/\s+/gu, " ").toLowerCase();
}

/** A payment names one invoice only when its reference matches exactly one. */
function explicitInvoice(
  invoices: readonly DossierEntry[],
  payment: DossierEntry,
): DossierEntry | null {
  const reference = rawReference(payment);
  const matches = invoices.filter(
    (invoice) => rawReference(invoice) === reference,
  );
  return matches.length === 1 ? (matches[0] as DossierEntry) : null;
}

function settle(
  item: Open,
  payment: DossierEntry,
  explicit: DossierEntry | null,
): void {
  item.left = 0;
  item.paidBy = payment;
  item.settlement = explicit?.id === item.invoice.id ? "explicit" : "assumed";
}

function applyAmount(
  item: Open,
  payment: DossierEntry,
  explicit: DossierEntry | null,
  remaining: number,
): number {
  if (item.left <= 0) return remaining;
  const paid = Math.min(item.left, remaining);
  item.left -= paid;
  if (item.left === 0) settle(item, payment, explicit);
  return remaining - paid;
}

/**
 * Gives each payment to its invoices: an explicit invoice reference first,
 * else the open invoice of exactly that amount, else the oldest open ones in
 * turn that are not dated after the payment. A payment before every invoice,
 * in another currency, without amount, or larger than what is due cannot be
 * resolved: the dossier stays unmeasured (D-319).
 */
function allocatePayments(
  invoices: DossierEntry[],
  payments: DossierEntry[],
): Open[] | null {
  const open: Open[] = [];
  for (const invoice of invoices) {
    if (invoice.amountMinor === null) return null;
    open.push({
      invoice,
      left: invoice.amountMinor,
      paidBy: null,
      settlement: "open",
    });
  }
  for (const payment of payments) {
    let amount = payment.amountMinor;
    if (amount === null) return null;
    const explicit = explicitInvoice(invoices, payment);
    if (explicit) {
      const item = open.find((one) => one.invoice.id === explicit.id);
      if (
        !item ||
        item.invoice.date > payment.date ||
        item.left <= 0 ||
        item.invoice.currency !== payment.currency
      )
        return null;
      amount = applyAmount(item, payment, explicit, amount);
    } else {
      const due = open.filter(
        (one) =>
          one.left > 0 &&
          one.invoice.currency === payment.currency &&
          one.invoice.date <= payment.date,
      );
      const exact = due.find((one) => one.left === amount);
      for (const item of exact ? [exact] : due) {
        if (amount === 0) break;
        amount = applyAmount(item, payment, explicit, amount);
      }
    }
    if (amount > 0) return null;
  }
  return open;
}

function distribute(
  events: readonly DossierEntry[],
  kind: DossierEntry["kind"],
  invoices: readonly DossierEntry[],
): DossierEntry[][] | null {
  const found = events.filter((event) => event.kind === kind).sort(byDate);
  if (found.length === 0) return null;
  if (found.length !== invoices.length) return null;
  return invoices.map((_, index) => [found[index] as DossierEntry]);
}

/**
 * Splits a dossier holding several invoices into one cycle per invoice. Each
 * step (receipt, approval, rework…) goes to an invoice only when the dossier
 * has exactly one per invoice, matched in date order; otherwise a main step
 * stays unknown and a rework or delivery stays at dossier level so it is
 * never attributed twice or lost.
 */
export function splitDossierCycles(events: DossierEntry[]): SplitDossier {
  const invoices = events.filter((e) => e.kind === "invoice").sort(byDate);
  const payments = events.filter((e) => e.kind === "payment").sort(byDate);
  if (invoices.length === 0) {
    return {
      cycles: [{ events, settlement: "unresolved" }],
      shared: [],
    };
  }
  const allocated = allocatePayments(invoices, payments);
  if (!allocated) {
    return {
      cycles: [{ events, settlement: "unresolved" }],
      shared: [],
    };
  }
  const distributed = new Map<DossierEntry["kind"], DossierEntry[][]>();
  for (const kind of [...stepKinds, ...extraKinds]) {
    const byInvoice = distribute(events, kind, invoices);
    if (byInvoice) distributed.set(kind, byInvoice);
  }
  const shared = extraKinds.flatMap((kind) =>
    distributed.has(kind)
      ? []
      : events.filter((event) => event.kind === kind).sort(byDate),
  );
  const cycles = allocated.map((item, index) => {
    const attached = [...stepKinds, ...extraKinds].flatMap(
      (kind) => distributed.get(kind)?.[index] ?? [],
    );
    return {
      events: [
        item.invoice,
        ...attached,
        ...(item.paidBy ? [item.paidBy] : []),
      ],
      settlement: item.settlement,
    };
  });
  return { cycles, shared };
}

export function splitCycles(events: DossierEntry[]): DossierEntry[][] {
  return splitDossierCycles(events).cycles.map((cycle) => cycle.events);
}
