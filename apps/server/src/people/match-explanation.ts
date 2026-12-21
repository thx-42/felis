import type { Locale } from "@felis/shared";
import { type TextKey, translate } from "../i18n/i18n.ts";
import type { MatchReason } from "./name-match.ts";

const reasonKeys: Record<MatchReason, TextKey> = {
  birthDate: "api:people.reasons.birthDate",
  birthPlace: "api:people.reasons.birthPlace",
  city: "api:people.reasons.city",
  sex: "api:people.reasons.sex",
  school: "api:people.reasons.school",
  employer: "api:people.reasons.employer",
  conflict: "api:people.reasons.conflict",
  partialName: "api:people.reasons.partialName",
  ambiguous: "api:people.reasons.ambiguous",
  differentSiren: "api:people.reasons.differentSiren",
  missingProof: "api:people.reasons.missingProof",
  sameName: "api:people.reasons.sameName",
  wordOrder: "api:people.reasons.wordOrder",
  initial: "api:people.reasons.initial",
  oneLetter: "api:people.reasons.oneLetter",
  sameEmail: "api:people.reasons.sameEmail",
  samePhone: "api:people.reasons.samePhone",
  sameSiren: "api:people.reasons.sameSiren",
  sameAddress: "api:people.reasons.sameAddress",
  differentWords: "api:people.reasons.differentWords",
  differentSex: "api:people.reasons.differentSex",
};

export function explainMatch(
  locale: Locale,
  reasons: readonly MatchReason[],
  fields?: { shared: string[]; different: string[]; calculation: string },
) {
  const clues = reasons.map((reason) => translate(locale, reasonKeys[reason]));
  const extra = fields?.shared.filter(
    (k) =>
      ![
        "phone",
        "address",
        "email",
        "siren",
        "birthDate",
        "birthPlace",
        "city",
        "school",
        "sex",
        "employer",
        "given",
        "family",
        "name",
        "extra",
      ].includes(k),
  );
  if (extra?.length)
    clues.push(
      translate(locale, "api:people.reasons.aligned", {
        fields: extra.join(", "),
      }),
    );
  if (fields?.different.length)
    clues.push(
      translate(locale, "api:people.reasons.divergent", {
        fields: fields.different.join(", "),
      }),
    );
  if (fields) clues.push(fields.calculation);
  return clues.join(" · ");
}
