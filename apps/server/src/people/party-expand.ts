import type { DocumentParty } from "@felis/shared";
import { parseName, sexOfName } from "./name-parse.ts";
import { isRoleOnly } from "./name-role.ts";

const marriedForm =
  /^(.+?)[,\s]+(?:épouse|epouse|ép\.|mariée|verheiratete|married to)\s+(.+?)(?:[,\s]+(?:née|nee|geb\.|born)\s+.+)?$/iu;

/** "Julie MARCHAND épouse VIDAL": known by the married name, birth name kept as a fact. */
function byMarriedName(party: DocumentParty): DocumentParty {
  if (party.kind !== "person") return party;
  const found = marriedForm.exec(party.name.trim());
  const first = found?.[1]?.split(/\s+/u) ?? [];
  const married = found?.[2]?.trim();
  const compound =
    first.length >= 3 &&
    /^(?:le|la|van|von|el|ben|al|de|du|des)$/iu.test(first.at(-2) ?? "");
  const start = compound ? -2 : -1;
  const birth = first.slice(start).join(" ");
  if (!married || !birth || first.length < 2) return party;
  return {
    ...party,
    name: [...first.slice(0, start), married].join(" "),
    data: [
      ...party.data,
      {
        key: "Nom de naissance",
        value: birth,
        where: party.name,
        group: null,
        highlight: false,
        confidence: 90,
      },
    ],
  };
}

/** A couple written as one party ("M. et Mme X") is two people. */
export function expandParties(
  parties: readonly DocumentParty[],
): DocumentParty[] {
  return parties.map(byMarriedName).flatMap((party) => {
    if (party.kind !== "person") return [party];
    if (isRoleOnly(party.name)) return [];
    const parsed = parseName(party.name);
    if (!parsed.couple) return [party];
    return parsed.people.map((one) => ({ ...party, name: one.label }));
  });
}

const sexWords = { m: "homme", f: "femme" } as const;

/** What the civility says is a fact too: it is kept with the person's card. */
export function withCivility(party: DocumentParty): DocumentParty {
  const sex = party.kind === "person" ? sexOfName(party.name) : undefined;
  if (!sex || party.data.some((item) => /^sexe?$/iu.test(item.key)))
    return party;
  return {
    ...party,
    data: [
      ...party.data,
      {
        key: "Sexe",
        value: sexWords[sex],
        where: party.name,
        group: null,
        highlight: false,
        confidence: 100,
      },
    ],
  };
}
