import type { DossierEntry } from "@felis/shared";

const stepKinds = ["received", "complete", "requested", "approved"] as const;

type Open = { invoice: DossierEntry; left: number; paidBy?: DossierEntry };

function byDate(left: DossierEntry, right: DossierEntry): number {
  return left.date < right.date
    ? -1
    : left.date > right.date
      ? 1
      : left.id < right.id
        ? -1
        : left.id > right.id
          ? 1
          : 0;
}

/**
 * Gives each payment to its invoices: first the open invoice of exactly that
 * amount, else the oldest open ones in turn. An invoice is paid by the payment
 * that settles it. Null when a payment cannot be placed (no amount, another
 * currency, more than what is due): the dossier stays unmeasured (D-319).
 */
function allocatePayments(
  invoices: DossierEntry[],
  payments: DossierEntry[],
): Open[] | null {
  const open: Open[] = [];
  for (const invoice of invoices) {
    if (invoice.amountMinor === null) return null;
    open.push({ invoice, left: invoice.amountMinor });
  }
  for (const payment of payments) {
    let amount = payment.amountMinor;
    if (amount === null) return null;
    const due = open.filter(
      (o) => o.left > 0 && o.invoice.currency === payment.currency,
    );
    const exact = due.find((o) => o.left === amount);
    for (const item of exact ? [exact] : due) {
      if (amount === 0) break;
      const paid = Math.min(item.left, amount);
      item.left -= paid;
      amount -= paid;
      if (item.left === 0) item.paidBy = payment;
    }
    if (amount > 0) return null;
  }
  return open;
}

/**
 * Splits a dossier holding several invoices into one cycle per invoice. Each
 * step (receipt, approval…) goes to an invoice only when the dossier has one
 * per invoice, matched in date order; otherwise that step stays unknown.
 * Returns the dossier whole when it cannot be split.
 */
export function splitCycles(events: DossierEntry[]): DossierEntry[][] {
  const invoices = events.filter((e) => e.kind === "invoice").sort(byDate);
  const payments = events.filter((e) => e.kind === "payment").sort(byDate);
  if (invoices.length < 2 && payments.length < 2) return [events];
  const allocated = allocatePayments(invoices, payments);
  if (!allocated) return [events];
  const steps = stepKinds.map((kind) => {
    const found = events.filter((e) => e.kind === kind).sort(byDate);
    return found.length === invoices.length ? found : [];
  });
  return allocated.map(({ invoice, paidBy }, index) => [
    invoice,
    ...steps.flatMap((found) => found[index] ?? []),
    ...(paidBy ? [paidBy] : []),
  ]);
}
