import { documentPartySchema } from "@felis/shared";
import { expect, test } from "vitest";
import { documentReadingSchema, modelPartySchema } from "./reading-types.ts";

test("only legacy facts can omit confidence", () => {
  const fact = { key: "city", value: "Example", where: "header" };
  const party = { name: "Ada Example", kind: "person", data: [fact] };
  expect(documentPartySchema.parse(party).data[0]?.confidence).toBeUndefined();
  expect(modelPartySchema.safeParse(party).success).toBe(false);
  expect(
    modelPartySchema.safeParse({ ...party, data: [{ ...fact, confidence: 0 }] })
      .success,
  ).toBe(true);
});

test("a reading that is too long is cut, not refused", () => {
  const item = { key: "Montant", value: "12 €", where: "x".repeat(120) };
  const reading = documentReadingSchema.parse({
    type: "Relevé",
    date: null,
    summary: "s".repeat(1200),
    data: Array.from({ length: 260 }, () => item),
    parties: Array.from({ length: 12 }, (_, index) => ({
      name: `Partie ${index}`,
      kind: "company",
      data: [item],
    })),
    followUp: null,
  });
  expect(reading.summary).toHaveLength(1000);
  expect(reading.data).toHaveLength(200);
  expect(reading.data[0]?.where).toHaveLength(80);
  expect(reading.parties).toHaveLength(10);
  expect(reading.parties[0]?.data[0]?.where).toHaveLength(80);
});
