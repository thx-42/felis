import type { DossierEntry } from "@felis/shared";
import { issuerKey, referenceKey } from "./dossier-keys.ts";

const financialKinds = new Set(["invoice", "credit", "payment"]);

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

function financialKey(entry: DossierEntry): string | null {
  if (!financialKinds.has(entry.kind)) return null;
  if (entry.amountMinor === null || entry.currency === null) return null;
  return JSON.stringify([
    entry.kind,
    entry.date,
    entry.amountMinor,
    entry.currency,
    issuerKey(entry.issuer),
    referenceKey(entry.reference),
  ]);
}

function bySource(left: DossierEntry, right: DossierEntry): number {
  if (left.path !== right.path) return left.path < right.path ? -1 : 1;
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
}

function groupConfirmed(events: readonly DossierEntry[]) {
  const groups = new Map<string, DossierEntry[]>();
  for (const event of events) {
    if (!event.confirmed) continue;
    const financial = financialKey(event);
    const key = financial
      ? `financial:${financial}`
      : `evidence:${factKey(event)}`;
    const group = groups.get(key);
    if (group) group.push(event);
    else groups.set(key, [event]);
  }
  return groups;
}

/**
 * Same fact seen through another source (scan and mail) counts once. Financial
 * facts are matched on their operation identity, not their citation. Two
 * identical operations inside one piece are kept and flagged as an ambiguity
 * instead of being silently merged or dropped.
 */
export function dedupeConfirmed(events: readonly DossierEntry[]): {
  canonical: DossierEntry[];
  duplicates: DossierEntry[][];
  ambiguous: DossierEntry[][];
} {
  const canonical: DossierEntry[] = [];
  const duplicates: DossierEntry[][] = [];
  const ambiguous: DossierEntry[][] = [];
  for (const group of groupConfirmed(events).values()) {
    if (group.length === 1) {
      canonical.push(group[0] as DossierEntry);
      continue;
    }
    const ordered = [...group].sort(bySource);
    const financial = financialKey(ordered[0] as DossierEntry) !== null;
    if (!financial) {
      canonical.push(ordered[0] as DossierEntry);
      duplicates.push(ordered);
      continue;
    }
    const paths = new Set(group.map((event) => event.path));
    if (paths.size === 1 || group.length > paths.size) {
      canonical.push(...ordered);
      ambiguous.push(ordered);
      continue;
    }
    canonical.push(ordered[0] as DossierEntry);
    duplicates.push(ordered);
  }
  const order = new Map(events.map((event, index) => [event.id, index]));
  canonical.sort(
    (left, right) =>
      left.date.localeCompare(right.date) ||
      (order.get(left.id) ?? 0) - (order.get(right.id) ?? 0),
  );
  return { canonical, duplicates, ambiguous };
}
