import { expect, test } from "vitest";
import { salvageReading } from "./reading-salvage.ts";
import { modelReadingSchema } from "./reading-types.ts";

const data = (more: object = {}) => ({
  key: "Total",
  value: "12,00 €",
  where: "p. 1",
  confidence: 80,
  ...more,
});

test("a value out of format loses only itself", () => {
  const reading = modelReadingSchema.parse(
    salvageReading({
      type: "Facture",
      date: "02/01/2024",
      summary: "Une facture.",
      data: [data({ value: 12, where: null, group: "x".repeat(60) })],
      events: [{ kind: "unknown" }],
      parties: [
        { name: "", kind: "person", data: [] },
        {
          name: "EDF",
          kind: "company",
          role: "r".repeat(60),
          data: [data({ confidence: 0.9 }), { key: "vide" }],
        },
      ],
      relations: [
        {
          partyId: 1,
          cardId: "a",
          relation: "client",
          evidence: "nom",
          confidence: 90,
        },
        {
          partyId: 2,
          cardId: "b",
          relation: "client",
          evidence: "nom",
          confidence: 90,
        },
      ],
      followUp: {
        title: "Payer",
        due: "bientôt",
        dueConfidence: 50,
        replyTo: "service client",
        replyConfidence: 10,
      },
    }),
  );
  expect(reading.date).toBe("2024-01-02");
  expect(reading.data).toMatchObject([{ value: "12", where: "" }]);
  expect(reading.data[0]?.group).toHaveLength(40);
  expect(reading.events).toEqual([]);
  expect(reading.parties.map((party) => party.name)).toEqual(["EDF"]);
  expect(reading.parties[0]?.role).toHaveLength(40);
  expect(reading.parties[0]?.data).toMatchObject([{ confidence: 90 }]);
  expect(reading.relations).toMatchObject([{ partyId: 1, cardId: "b" }]);
  expect(reading.followUp).toMatchObject({ due: null, replyTo: null });
});

test("an answer without a type still fails", () => {
  const raw = salvageReading({ summary: "Sans type.", parties: [], data: [] });
  expect(modelReadingSchema.safeParse(raw).success).toBe(false);
});
