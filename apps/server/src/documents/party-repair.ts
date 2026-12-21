import type { DocumentParty } from "@felis/shared";
import {
  generationOf,
  isProfessional,
  parseName,
} from "../people/name-parse.ts";

const escapeRegex = (word: string) =>
  word.replaceAll(/[.*+?^${}()|[\]\\]/gu, "\\$&");

/** The first place the name is written in the text, with what sits before and after it. */
function around(name: string, text: string) {
  const words = name.trim().split(/\s+/u).map(escapeRegex);
  if (!words.length || !words[0]) return undefined;
  const found = new RegExp(
    `(\\S+\\s+)?(${words.join("[\\s,]+")})([^\\n;]{0,40})`,
    "iu",
  ).exec(text);
  return found
    ? {
        before: found[1]?.trim() ?? "",
        written: found[2] ?? name,
        after: found[3] ?? "",
      }
    : undefined;
}

const civil = (name: string) =>
  parseName(name).people[0]?.sex !== undefined || isProfessional(name);

/**
 * The reading may drop what the document writes next to a name: « M. », « Dr »,
 * « (fils) », « épouse VIDAL ». Those decide who someone is, so they are put
 * back from the text, whatever the model chose to keep.
 */
export function repairName(name: string, text: string): string {
  const seen = around(name, text);
  if (!seen) return name;
  let repaired = name;
  if (!civil(repaired) && seen.before && civil(`${seen.before} ${repaired}`))
    repaired = `${seen.before} ${repaired}`;
  const tail =
    /^[\s,]*(\(?\s*(?:fils|père|pere|junior|jr|senior|sr)\.?\s*\)?)/iu.exec(
      seen.after,
    );
  if (
    tail?.[1] &&
    !generationOf(repaired) &&
    generationOf(`${repaired} ${tail[1]}`)
  )
    repaired = `${repaired} ${tail[1].trim()}`;
  const married =
    /^[\s,]*((?:épouse|epouse|née|nee)\s+[\p{L}'-]+(?:\s+[\p{L}'-]+)?)/iu.exec(
      seen.after,
    );
  if (
    married?.[1] &&
    !/épouse|epouse/iu.test(repaired) &&
    /^[\s,]*[ée]pouse/iu.test(seen.after)
  )
    repaired = `${repaired} ${married[1].trim()}`;
  return repaired;
}

export function repairParties(
  parties: readonly DocumentParty[],
  text: string,
): DocumentParty[] {
  return parties.map((party) =>
    party.kind === "person"
      ? { ...party, name: repairName(party.name, text) }
      : party,
  );
}
