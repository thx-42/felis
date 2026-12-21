import { documentPartySchema } from "@felis/shared";
import { expect, test } from "vitest";
import { mergeParties } from "./reading-parts.ts";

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
