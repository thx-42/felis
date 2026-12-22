import { expect, test } from "vitest";
import { splitScan } from "./scan-split.ts";

const page = (text: string) => `${text} — Atelier Fictif, 12 rue des Exemples`;

test("a scanned batch is cut on blank sheets and on pages numbered 1", () => {
  const parts = splitScan([
    page("Facture F-1 Page 1/2"),
    page("Facture F-1 Page 2/2"),
    page("Devis D-7 page 1 of 1"),
    "  \n ",
    page("Bon de livraison BL-3"),
    page("Suite du bon de livraison"),
  ]);
  expect(parts.map(({ from, to }) => [from, to])).toEqual([
    [1, 2],
    [3, 3],
    [5, 6],
  ]);
  expect(parts[0]?.text).toContain("Page 2/2");
});

test("a batch with nothing to cut on stays whole", () => {
  const parts = splitScan([page("Contrat"), page("Annexe"), page("第2页")]);
  expect(parts).toHaveLength(1);
  expect(parts[0]).toMatchObject({ from: 1, to: 3 });
});
