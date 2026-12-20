import type { DossierEntry } from "@felis/shared";

function factKey(entry: DossierEntry): string {
  const evidence = entry.evidence.trim().replace(/\s+/g, " ").toLowerCase();
  return JSON.stringify([
    entry.kind,
    entry.date,
    entry.amountMinor,
    entry.currency,
    evidence,
  ]);
}

/** Same fact seen through another source (scan and mail) counts once. */
export function dedupeConfirmed(events: readonly DossierEntry[]): {
  canonical: DossierEntry[];
  duplicates: DossierEntry[][];
} {
  const groups = new Map<string, DossierEntry[]>();
  for (const event of events) {
    if (!event.confirmed) continue;
    const key = factKey(event);
    const group = groups.get(key);
    if (group) group.push(event);
    else groups.set(key, [event]);
  }
  const canonical: DossierEntry[] = [];
  const duplicates: DossierEntry[][] = [];
  for (const group of groups.values()) {
    canonical.push(group[0] as DossierEntry);
    if (group.length > 1) duplicates.push(group);
  }
  const order = new Map(events.map((event, index) => [event.id, index]));
  canonical.sort(
    (left, right) =>
      left.date.localeCompare(right.date) ||
      (order.get(left.id) ?? 0) - (order.get(right.id) ?? 0),
  );
  return { canonical, duplicates };
}
