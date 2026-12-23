import type { PersonCardConflict } from "@felis/shared";
import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { cardFact } from "../db/schema.ts";
import { fold } from "../documents/fold.ts";

type Field = PersonCardConflict["field"];

function fieldOf(key: string): Field {
  const folded = fold(key);
  if (/telephone|phone|mobile|portable|whatsapp|\btel\b/.test(folded)) {
    return "phone";
  }
  if (/email|mail|courriel/.test(folded)) return "email";
  if (/adresse|address|domicile/.test(folded)) return "address";
  return "other";
}

function valueKey(field: Field, value: string): string {
  if (field === "phone") {
    const digits = value.replace(/\D/g, "");
    return digits || fold(value);
  }
  if (field === "email") return value.trim().toLowerCase();
  return fold(value);
}

type ValueEntry = { value: string; sources: Set<string> };
type Group = {
  key: string;
  field: Field;
  values: Map<string, ValueEntry>;
};

function differsBySource(first: ValueEntry, second: ValueEntry): boolean {
  for (const one of first.sources) {
    for (const other of second.sources) {
      if (one !== other) return true;
    }
  }
  return false;
}

function hasConflict(group: Group): boolean {
  const entries = [...group.values.values()];
  return entries.some((first, index) =>
    entries.slice(index + 1).some((second) => differsBySource(first, second)),
  );
}

function toConflict(group: Group): PersonCardConflict {
  return {
    key: group.key,
    field: group.field,
    values: [...group.values.values()].map((entry) => ({
      value: entry.value,
      source: [...entry.sources][0] ?? "",
    })),
  };
}

/**
 * Facts that disagree on the same key, each value from a different source, for
 * what a person has one of: two invoices or two children are no disagreement.
 * No model: only what the card already stores.
 */
export function conflictsOfCard(
  db: Database,
  cardId: string,
): PersonCardConflict[] {
  const groups = new Map<string, Group>();
  for (const fact of db
    .select()
    .from(cardFact)
    .where(eq(cardFact.cardId, cardId))
    .all()) {
    const keyFolded = fold(fact.key);
    const field = fieldOf(fact.key);
    if (field === "other" && !/naissance|birth/.test(keyFolded)) continue;
    const group = groups.get(keyFolded) ?? {
      key: fact.key.trim(),
      field,
      values: new Map(),
    };
    const normalized = valueKey(group.field, fact.value);
    if (!normalized) continue;
    const source = (fact.sourceDocPath ?? fact.source).trim();
    const entry = group.values.get(normalized) ?? {
      value: fact.value.trim(),
      sources: new Set<string>(),
    };
    if (source) entry.sources.add(source);
    group.values.set(normalized, entry);
    groups.set(keyFolded, group);
  }
  return [...groups.values()].filter(hasConflict).map(toConflict);
}
