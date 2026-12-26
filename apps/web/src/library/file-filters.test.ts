import type { DocumentSummary } from "@felis/shared";
import { expect, test } from "vitest";
import { type FileFilters, filterOptions, noFilters } from "./file-filters.ts";
import { summary } from "./files-testing.tsx";

const now = new Date("2026-06-15T12:00:00Z");
const documents: DocumentSummary[] = [
  {
    ...summary,
    path: "a",
    type: "Facture",
    people: [{ cardId: "alice", name: "Alice", kind: "person" }],
    addedBy: "Teo",
    date: "2026-06-10",
  },
  {
    ...summary,
    path: "b",
    type: "Facture",
    people: [{ cardId: "bob", name: "Bob", kind: "person" }],
    addedBy: "Moka",
    date: "2026-04-01",
  },
  {
    ...summary,
    path: "c",
    type: "Contrat",
    people: [{ cardId: "bob", name: "Bob", kind: "person" }],
    addedBy: "Teo",
    date: "2024-01-01",
  },
];

test("each facet counts the files kept by the other filters, not itself", () => {
  const filters: FileFilters = {
    ...noFilters,
    person: "Bob",
    type: "Facture",
  };
  expect(filterOptions(documents, filters, now)).toEqual({
    person: [
      { value: "Alice", count: 1 },
      { value: "Bob", count: 1 },
    ],
    type: [
      { value: "Contrat", count: 1 },
      { value: "Facture", count: 1 },
    ],
    date: [
      { value: "month", count: 0 },
      { value: "quarter", count: 1 },
      { value: "year", count: 1 },
      { value: "older", count: 0 },
    ],
    addedBy: [{ value: "Moka", count: 1 }],
  });
});
