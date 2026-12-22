import { expect, test } from "vitest";
import { documentReadingSchema } from "./reading-schema.ts";

test("a reading that is too long is cut, not refused", () => {
  const item = { key: "Montant", value: "12 €", where: "x".repeat(120) };
  const reading = documentReadingSchema.parse({
    type: "Relevé",
    date: null,
    summary: "s".repeat(1200),
    data: Array.from({ length: 60 }, () => item),
    parties: Array.from({ length: 12 }, (_, index) => ({
      name: `Partie ${index}`,
      kind: "company",
      data: [item],
    })),
    followUp: null,
  });
  expect(reading.summary).toHaveLength(1000);
  expect(reading.data).toHaveLength(50);
  expect(reading.data[0]?.where).toHaveLength(80);
  expect(reading.parties).toHaveLength(10);
  expect(reading.parties[0]?.data[0]?.where).toHaveLength(80);
});
