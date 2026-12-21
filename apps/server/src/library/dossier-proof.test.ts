import { expect, test } from "vitest";
import { checked } from "./dossier-store.ts";

const bill = {
  issuer: "Azur",
  reference: "DEV-987",
  kind: "invoice" as const,
  date: "2026-05-01",
  amountMinor: 500000,
  currency: "EUR",
  confidence: 99,
};
test.each(["5 000 EUR", "5.000,00 EUR", "5,000.00 EUR", "5000 €"])(
  "accepts an exact price %s",
  (price) => {
    const evidence = `Azur DEV987 facture 1/5/2026 ${price}`;
    expect(checked({ ...bill, evidence }, evidence)).toBe(true);
  },
);
test.each([
  "à payer",
  "non payé",
  "paiement en attente",
  "payment rejected",
  "règlement prévu",
  "facture",
])("does not settle on %s", (state) => {
  const evidence = `Azur DEV-987 ${state} 01/05/2026 5000 EUR`;
  expect(checked({ ...bill, kind: "payment", evidence }, evidence)).toBe(false);
});
