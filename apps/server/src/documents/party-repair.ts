import type { DocumentParty } from "@felis/shared";
import {
  generationOf,
  isProfessional,
  parseName,
  sexOfName,
} from "../people/name-parse.ts";
import { fold } from "./fold.ts";

const escapeRegex = (word: string) =>
  word.replaceAll(/[.*+?^${}()|[\]\\]/gu, "\\$&");

/** Same length as the text: accents, case and curly quotes fall away, offsets stay. */
function plain(text: string): string {
  return [...text]
    .map((char) => {
      if (char === "’") return "'";
      const base = char.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
      return base.length === char.length ? base : char;
    })
    .join("");
}

/** « (fils) … (fille) » lists who is what to whom: a kinship, not a name's suffix. */
const kinship =
  /\(\s*(?:fille|conjoint|conjointe|veuf|veuve|époux|épouse)\s*\)/iu;

type Sighting = { before: string; written: string; after: string };

const generation =
  /^[\s,]*(\(\s*(?:fils|père|pere|junior|jr|senior|sr)\.?\s*\)|(?:jr|sr)\.(?=\s)|(?:fils|père|pere|junior|jr|senior|sr)\.?(?=\s*(?:[,;)\n]|$)))/iu;
const married =
  /^[ \t,]*((?:[ÉEée]pouse|[ÉE]POUSE)[ \t]+(?:(?:Le|La|Van|Von|El|Ben|Al|LE|LA|VAN|VON|EL|BEN|AL)[ \t]+)?\p{Lu}[\p{L}'’-]*)/u;

/** Every place the name is written, with the word before it and what follows. */
function sightings(words: string[], text: string): Sighting[] {
  text = text.normalize("NFC");
  const flat = plain(text);
  if (flat.length !== text.length || !words.length) return [];
  const body = words
    .map((word) => escapeRegex(plain(word.normalize("NFC"))))
    .join("[\\s,'-]+");
  const finder = new RegExp(
    `(?:(?<![\\p{L}\\p{N}])([\\p{L}.]{1,20})[^\\S\\n]+)?(?<![\\p{L}\\p{N}])(${body})(?![\\p{L}\\p{N}])(?=([^\\n;]{0,60}))`,
    "giu",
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

function occurrences(words: string[], text: string) {
  const direct = sightings(words, text);
  const reversed = [...words].reverse();
  return words.join(" ") === reversed.join(" ")
    ? direct
    : [...direct, ...sightings(reversed, text)];
}

/** « DR Déménagements Rhône » is a logo and its name, not « Dr ». */
function spellsInitials(mark: string, name: string): boolean {
  const initials = name
    .split(/[\s'’-]+/u)
    .map((word) => word[0] ?? "")
    .join("");
  return (
    // « M. MARTIN » is a man: one letter or a dot is no logo.
    /^\p{Lu}{2,}$/u.test(mark) && fold(mark) === fold(initials)
  );
}

function civility(name: string, seen: Sighting[]): string {
  const marks = new Set(
    seen
      .map((one) => one.before)
      .filter((word) => /^[\p{Lu}\p{Lo}]\p{L}*\.?$/u.test(word))
      .filter((word) => !spellsInitials(word, name))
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
  const parsed = parseName(name);
  if (parsed.couple) return name;
  const bare =
    parsed.people[0]?.bare.replace(/\s+[ée]pouse\s+.+$/iu, "") ?? name;
  const words = bare.trim().split(/\s+/u);
  const seen = occurrences(words, text);
  if (!seen.length) return name;
  let repaired = name;
  const mark = civility(bare, seen);
  const titled = `${mark} ${bare}`;
  if (
    mark &&
    (!civil(name) ||
      sexOfName(name) !== sexOfName(titled) ||
      isProfessional(name) !== isProfessional(titled))
  ) {
    repaired = civil(name) ? name.replace(/^\S+/u, mark) : `${mark} ${name}`;
  }
  const tail = kinship.test(text) ? "" : agreed(seen, generation);
  if (tail)
    repaired = `${generationOf(name) ? repaired.replace(/\s+\(?(?:fils|junior|jr|jun|père|pere|senior|sr|sen)\.?\)?$/iu, "") : repaired} ${tail}`;
  const wife = agreed(seen, married);
  if (wife)
    repaired = `${repaired.replace(/\s+[ée]pouse\s+.+$/iu, "")} ${wife}`;
  return repaired;
}

/** « X — Service client » is X: the desk that wrote is no other company. */
const desk =
  /\s+[—–|-]\s+(?:service (?:clients?|consommateurs)|customer (?:service|care|support)|atención al cliente|kunden(?:dienst|service)|カスタマーサポート|客服(?:中心)?)\s*$/iu;

export function repairParties(
  parties: readonly DocumentParty[],
  text: string,
): DocumentParty[] {
  return parties.map((read) => {
    const party =
      read.kind === "company" && desk.test(read.name)
        ? { ...read, name: read.name.replace(desk, "") }
        : read;
    const name = repairName(party.name, text);
    const bare = parseName(name).people[0]?.bare ?? name;
    const seen = occurrences(bare.split(/\s+/u), text);
    const person = civility(bare, seen);
    const company = seen.some(
      ({ before, after }) =>
        /^(?:sas|sarl|eurl|sasu|gmbh|ltd)$/iu.test(before) ||
        /^\s*,?\s*(?:sas|sarl|eurl|sasu|gmbh|ltd)\b/iu.test(after),
    );
    if (company && party.kind === "company") return party;
    if (company && !person) return { ...party, kind: "company" };
    if (
      person ||
      party.kind === "person" ||
      (name !== party.name && civil(name))
    )
      return { ...party, name, kind: "person" };
    return party;
  });
}

// Count only, so no document content reaches the logs.
export function omittedPeople(parties: readonly DocumentParty[], text: string) {
  const names = parties.map((p) => ` ${fold(p.name)} `);
  text = text.normalize("NFC");
  const mentions = text.matchAll(
    /(?<!\p{L})(?:Mme|M\.|Monsieur|Madame|Dr\.?|السيد|السيدة)[ \t]+([\p{Lu}\p{Script=Arabic}][\p{L}’-]+[ \t]+[\p{Lu}\p{Script=Arabic}][\p{L}’-]+)/gu,
  );
  const missing = new Set<string>();
  for (const match of mentions) {
    const after = text.slice(
      match.index + match[0].length,
      match.index + match[0].length + 40,
    );
    const name = fold([match[1], generation.exec(after)?.[1]].join(" "));
    if (
      !names.some((n) =>
        name.split(" ").every((word) => n.includes(` ${word} `)),
      )
    )
      missing.add(name);
  }
  return missing.size;
}
