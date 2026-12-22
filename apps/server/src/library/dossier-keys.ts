import { fold } from "../documents/entities.ts";

const legalForms = new Set([
  "sarl",
  "sas",
  "sasu",
  "eurl",
  "sa",
  "sci",
  "snc",
  "scop",
  "ei",
  "ltd",
  "llc",
  "inc",
  "gmbh",
  "sl",
]);
const numberWords = new Set(["n", "no", "num", "numero", "ref", "reference"]);

/** « MAISON INDIGO SARL » and « Maison Indigo » are the same issuer (D-320). */
export function issuerKey(issuer: string): string {
  return fold(issuer)
    .split(" ")
    .filter((word) => !legalForms.has(word))
    .join(" ");
}

/** « N° DEV-987 », « dev 987 » and « DEV987 » are the same reference (D-320). */
export function referenceKey(reference: string): string {
  const words = fold(reference).split(" ");
  while (words.length > 1 && numberWords.has(words[0] ?? "")) words.shift();
  return words.join("");
}
