import type { PersonCardFact } from "@felis/shared";

/** Keys that hold a trade, a job or a role, in the languages the app speaks. */
const roleKeys = new Set([
  "metier",
  "profession",
  "role",
  "poste",
  "fonction",
  "job",
  "occupation",
  "beruf",
  "titel",
  "rol",
  "puesto",
  "ocupacion",
  "profesion",
  "oficio",
  "職種",
  "役割",
  "職業",
  "职业",
  "职位",
  "职务",
]);

function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\d]+/gu, " ")
    .trim();
}

/** The first fact that names a trade or a role, if the card has one. */
export function roleFact(
  facts: readonly Pick<PersonCardFact, "key" | "value">[],
): string | undefined {
  const found = facts.find((fact) => roleKeys.has(fold(fact.key)));
  const value = found?.value.trim();
  return value ? value : undefined;
}
