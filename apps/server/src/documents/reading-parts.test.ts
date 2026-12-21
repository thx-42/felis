import { documentPartySchema } from "@felis/shared";
import { expect, test } from "vitest";
import { mergeParties, mergeReading } from "./reading-parts.ts";
import { documentReadingSchema } from "./reading-types.ts";
import { resolvedRelations } from "./relations.ts";

test("adjacent slices combine facts only for a party in the overlap", () => {
  const party = documentPartySchema.parse({
    name: "Ada Exemple",
    kind: "person",
    data: [],
  });
  const other = {
    ...party,
    name: "ADA EXEMPLE",
    data: [
      {
        key: "City",
        value: "Azur",
        where: "header",
        group: null,
        highlight: false,
      },
    ],
  };
  const link = {
    partyId: 1,
    party: other.name,
    cardId: "example",
    relation: "parent",
    confidence: 70,
    evidence: "header",
  };
  const parts = [
    { parties: [party], relations: [] },
    { parties: [other], relations: [link] },
  ];
  expect(mergeParties(parts, " ".repeat(19500).concat("Ada Exemple"))).toEqual({
    parties: [{ ...party, data: other.data }],
    relations: [{ ...link, party: party.name }],
  });
  expect(mergeParties(parts, "").relations[0]?.partyId).toBe(2);
});

test("a later slice can update a follow-up and clear its deadline", () => {
  const first = documentReadingSchema.parse({
    type: "invoice",
    date: "2026-01-01",
    summary: "Invoice due on 15 January.",
    data: [],
    parties: [],
    followUp: {
      title: "Pay invoice INV-42",
      due: "2026-01-15",
      dueConfidence: 90,
      replyTo: null,
      replyConfidence: 0,
      question: null,
    },
  });
  const updated = documentReadingSchema.parse({
    ...first,
    summary: "Annex moves the deadline to 31 January.",
    followUp: { ...first.followUp, due: "2026-01-31", dueConfidence: 95 },
  });
  expect(mergeReading(first, [updated], "").followUp).toEqual(updated.followUp);
  const cancelled = documentReadingSchema.parse({
    ...updated,
    summary: "Annex withdraws the deadline.",
    followUp: {
      ...updated.followUp,
      due: null,
      dueConfidence: 0,
    },
  });
  const merged = mergeReading(first, [updated, cancelled], "");
  expect(merged.followUp).toEqual(cancelled.followUp);
  expect(merged.summary).toContain("withdraws the deadline");
});

test("an old relation without partyId resolves a unique normalized party", () => {
  const party = documentPartySchema.parse({
    name: "Ada Exemple",
    kind: "person",
    data: [],
  });
  const oldLink = {
    party: "  ada   EXEMPLE ",
    cardId: "example",
    relation: "parent",
    confidence: 70,
    evidence: "header",
  };
  const merged = mergeParties([{ parties: [party], relations: [oldLink] }], "");
  expect(merged.relations).toEqual([
    { ...oldLink, party: party.name, partyId: 1 },
  ]);
  expect(
    resolvedRelations(merged.relations, merged.parties, [new Set()]),
  ).toEqual(merged.relations);
});

test("an old relation without partyId abstains when the normalized name is ambiguous", () => {
  const first = documentPartySchema.parse({
    name: "Ada Exemple",
    kind: "person",
    data: [],
  });
  const second = { ...first, name: "ADA EXEMPLE" };
  const oldLink = {
    party: "ada exemple",
    cardId: "example",
    relation: "parent",
    confidence: 70,
    evidence: "header",
  };
  const merged = mergeParties(
    [{ parties: [first, second], relations: [oldLink] }],
    "",
  );
  expect(merged.relations).toEqual([oldLink]);
  expect(
    resolvedRelations(merged.relations, merged.parties, [new Set(), new Set()]),
  ).toEqual([]);
});
