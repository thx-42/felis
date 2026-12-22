import { fold } from "../documents/fold.ts";

const linkWords = new Set(["de", "du", "des", "la", "le", "les", "l", "d"]);

const roleWords = new Set([
  "directeur",
  "directrice",
  "president",
  "presidente",
  "gerant",
  "gerante",
  "responsable",
  "service",
  "client",
  "cliente",
  "madame",
  "monsieur",
  "madam",
  "sir",
  "titulaire",
  "destinataire",
  "adherent",
  "adherente",
]);

/** « Monsieur le Directeur » names a role, not a person. */
export function isRoleOnly(raw: string): boolean {
  const words = fold(raw)
    .split(" ")
    .filter((word) => word && !linkWords.has(word));
  return words.length > 0 && words.every((word) => roleWords.has(word));
}
