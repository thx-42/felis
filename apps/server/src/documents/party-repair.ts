import type { DocumentParty } from "@felis/shared";
import {
  generationOf,
  isProfessional,
  parseName,
} from "../people/name-parse.ts";

const escapeRegex = (word: string) =>
  word.replaceAll(/[.*+?^${}()|[\]\\]/gu, "\\$&");

/** Same length as the text: accents, case and curly quotes fall away, offsets stay. */
function plain(text: string): string {
  return [...text]
    .map((char) => {
      if (char === "’") return "'";
      const base = char.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
      return base.length === 1 ? base : char;
    })
    .join("");
}

type Sighting = { before: string; written: string; after: string };

const generation =
  /^[\s,]*(\(\s*(?:fils|père|pere|junior|jr|senior|sr)\.?\s*\)|(?:fils|père|pere|junior|jr|senior|sr)\.?(?=\s*(?:[,;)\n]|$)))/iu;
const married =
  /^[\s,]*((?:épouse|epouse)\s+(?!de\b|d['’]|du\b)\p{Lu}[\p{L}'’-]+(?:\s+(?!n[ée]e\b)\p{Lu}[\p{L}'’-]+)?)/iu;

/** Every place the name is written, with the word before it and what follows. */
function sightings(words: string[], text: string): Sighting[] {
  const flat = plain(text);
  if (flat.length !== text.length || !words.length) return [];
  const body = words.map((word) => escapeRegex(plain(word))).join("[\\s,'-]+");
  const finder = new RegExp(
    `(?:(?<![\\p{L}\\p{N}])([\\p{L}.]{1,20})[^\\S\\n]+)?(?<![\\p{L}\\p{N}])(${body})(?![\\p{L}\\p{N}])(?=([^\\n;]{0,60}))`,
    "gu",
  );
  return [...flat.matchAll(finder)].map((found) => {
    const start = found.index ?? 0;
    const before = found[1] ? text.slice(start, start + found[1].length) : "";
    const afterAt = start + found[0].length;
    return {
      before,
      written: text.slice(afterAt - (found[2]?.length ?? 0), afterAt),
      after: text.slice(afterAt, afterAt + (found[3]?.length ?? 0)),
    };
  });
}

const civil = (name: string) =>
  parseName(name).people[0]?.sex !== undefined || isProfessional(name);

function civility(name: string, seen: Sighting[]): string {
  const marks = new Set(
    seen
      .map((one) => one.before)
      .filter((word) => /^\p{Lu}\p{L}*\.?$/u.test(word))
      .filter((word) => civil(`${word} ${name}`))
      .map((word) => word),
  );
  const others = seen.filter((one) => !marks.has(one.before)).length;
  // Two different marks (« Dr » here, « M. » there) are two people: leave it.
  return marks.size === 1 && others <= 1 ? ([...marks][0] ?? "") : "";
}

/** What follows the name, if every sighting that has something says the same (« père » here, « fils » there: two people). */
function agreed(seen: Sighting[], pattern: RegExp): string {
  const marks = new Map(
    seen.flatMap((one) => {
      const mark = pattern.exec(one.after)?.[1];
      return mark ? [[mark.toLowerCase(), mark] as const] : [];
    }),
  );
  return marks.size === 1 ? ([...marks.values()][0] ?? "") : "";
}

/**
 * The reading may drop what the document writes next to a name: « M. », « Dr »,
 * « (fils) », « épouse VIDAL ». Those decide who someone is, so they are put
 * back from the text, whatever the model chose to keep.
 */
export function repairName(name: string, text: string): string {
  const bare = parseName(name).people[0]?.bare ?? name;
  const words = bare.trim().split(/\s+/u);
  let seen = sightings(words, text);
  if (!seen.length) seen = sightings([...words].reverse(), text);
  if (!seen.length) return name;
  let repaired = name;
  const mark = civil(repaired) ? "" : civility(bare, seen);
  if (mark) repaired = `${mark} ${repaired}`;
  const tail = agreed(seen, generation);
  if (tail && !generationOf(repaired)) repaired = `${repaired} ${tail.trim()}`;
  const wife = agreed(seen, married);
  if (wife && !/[ée]pouse/iu.test(repaired)) repaired = `${repaired} ${wife}`;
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
