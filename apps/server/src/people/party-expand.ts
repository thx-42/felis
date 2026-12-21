import type { DocumentParty } from "@felis/shared";
import { parseName, sexOfName } from "./name-parse.ts";

/** A couple written as one party ("M. et Mme X") is two people. */
export function expandParties(
  parties: readonly DocumentParty[],
): DocumentParty[] {
  return parties.flatMap((party) => {
    if (party.kind !== "person") return [party];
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
