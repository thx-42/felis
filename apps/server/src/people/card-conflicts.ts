import type { PersonCardConflict } from "@felis/shared";
import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { card, cardFact } from "../db/schema.ts";
import { entities } from "../documents/entities.ts";
import { fold } from "../documents/fold.ts";
import { documentDates } from "../library/document-meta-queries.ts";
import { dateIn } from "./profile-match.ts";
import { successive } from "./successive.ts";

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

/** What a value says, whatever its writing; nothing when it says too little. */
function valueKey(field: Field, value: string): string {
  if (field === "phone") {
    const digits = value.replace(/\D/g, "").replace(/^(?:0033|33|0)/, "");
    // « 04 72 023 (cut in the text) » is no number to disagree with.
    return digits.length < 7 ? "" : digits;
  }
  if (field === "email") return value.trim().toLowerCase();
  if (field === "address") {
    const [found] = entities(value, "");
    if (found?.kind === "address") return found.value;
  }
  return dateIn(fold(value)) ?? fold(value);
}

/** « Lyon (69006) » and « Lyon 6e (69006) »: one only says more. */
function sameWords(first: string, second: string): boolean {
  const [short = [], long = []] = [fold(first), fold(second)]
    .map((one) => one.split(" "))
    .sort((a, b) => a.length - b.length);
  return short.every((word) => long.includes(word));
}

type FactRow = typeof cardFact.$inferSelect;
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
  const rows = db
    .select({ fact: cardFact, workspaceId: card.workspaceId })
    .from(cardFact)
    .innerJoin(card, eq(card.id, cardFact.cardId))
    .where(eq(cardFact.cardId, cardId))
    .all();
  for (const { fact } of rows) addValue(groups, fact);
  const found = [...groups.values()].filter(hasConflict);
  const [first] = rows;
  if (!first || !found.length) return [];
  const dates = documentDates(db, first.workspaceId);
  const moved = (group: Group) =>
    group.field === "address" &&
    successive(
      [...group.values.values()].map(({ sources }) =>
        [...sources].flatMap((source) => dates.get(source) ?? []),
      ),
    );
  return found.filter((group) => !moved(group)).map(toConflict);
}

function addValue(groups: Map<string, Group>, fact: FactRow) {
  const keyFolded = fold(fact.key);
  const field = fieldOf(fact.key);
  if (field === "other" && !/naissance|birth/.test(keyFolded)) return;
  const group = groups.get(keyFolded) ?? {
    key: fact.key.trim(),
    field,
    values: new Map(),
  };
  let normalized = valueKey(group.field, fact.value);
  if (!normalized) return;
  const value = fact.value.trim();
  if (field === "address" || field === "other")
    for (const [key, entry] of group.values)
      if (sameWords(entry.value, value)) normalized = key;
  const source = (fact.sourceDocPath ?? fact.source).trim();
  const entry = group.values.get(normalized) ?? {
    value,
    sources: new Set<string>(),
  };
  if (source) entry.sources.add(source);
  group.values.set(normalized, entry);
  groups.set(keyFolded, group);
}
