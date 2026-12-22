import type { DocumentParty } from "@felis/shared";
import { birthNameKey } from "./birth-name.ts";
import { generationOf, parseName, sexOfName } from "./name-parse.ts";
import { isRoleOnly } from "./name-role.ts";
import { sameWords } from "./same-name.ts";

const marriedForm =
  /^(.+?)[,\s]+(?:épouse|epouse|ép\.|mariée|verheiratete|married to)\s+(.+?)(?:[,\s]+(?:née|nee|geb\.|born)\s+.+)?$/iu;

const bornForm =
  /^(.+?)[,\s]+\(?(?:née?|nee|geb\.|geborene|born)\s+(?!(?:le|en|à|on|in|am)\s)([^)\d]+)\)?$/iu;

function withBirthName(
  party: DocumentParty,
  name: string,
  birth: string,
): DocumentParty {
  return {
    ...party,
    name,
    data: [
      ...party.data,
      {
        key: birthNameKey,
        value: birth,
        where: party.name.slice(0, 80),
        group: null,
        highlight: false,
        confidence: 90,
      },
    ],
  };
}

/** "Julie VIDAL née MARCHAND" and "Julie MARCHAND épouse VIDAL": known by the married name, birth name kept as a fact. */
function byMarriedName(party: DocumentParty): DocumentParty {
  if (party.kind !== "person") return party;
  const written = party.name.trim();
  const found = marriedForm.exec(written);
  const born = found ? null : bornForm.exec(written);
  // « Julie née MARCHAND » has no other family name to go by.
  if (
    born?.[1] &&
    born[2] &&
    (parseName(born[1]).people[0]?.words.length ?? 0) > 1
  )
    return withBirthName(party, born[1], born[2].trim());
  const first = found?.[1]?.split(/\s+/u) ?? [];
  const married = found?.[2]?.trim();
  const compound =
    first.length >= 3 &&
    /^(?:le|la|van|von|el|ben|al|de|du|des)$/iu.test(first.at(-2) ?? "");
  const start = compound ? -2 : -1;
  const birth = first.slice(start).join(" ");
  if (!married || !birth || first.length < 2) return party;
  return withBirthName(
    party,
    [...first.slice(0, start), married].join(" "),
    birth,
  );
}

const kinshipNote =
  /\s*\(\s*(?:fille|m[èe]re|conjointe?|veuf|veuve|[ée]poux|[ée]pouse|daughter|mother|wife|husband|widow|spouse)\s*\)\s*$/iu;

/**
 * « Paul X (fils) » beside « Anne X (fille) » lists who is what to the
 * deceased: no part of a name. Two people of one name keep what tells them apart.
 */
export function withoutKinship(
  parties: readonly DocumentParty[],
): DocumentParty[] {
  if (!parties.some((party) => kinshipNote.test(party.name)))
    return [...parties];
  return parties.map((party) => {
    if (party.kind !== "person") return party;
    const twin = parties.some(
      (other) => other !== party && sameWords(other.name, party.name),
    );
    const name = party.name.replace(kinshipNote, "");
    return {
      ...party,
      name:
        generationOf(name) && !twin
          ? name.replace(/\s*\([^()]*\)\s*$/u, "")
          : name,
    };
  });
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
