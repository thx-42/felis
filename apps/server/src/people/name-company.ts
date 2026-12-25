import { clue } from "./identity-clue.ts";
import { bestPairs } from "./name-pairs.ts";
import type { NameEvidence } from "./name-score.ts";

export const legalForms = new Set([
  "sa",
  "sas",
  "sasu",
  "sarl",
  "sarls",
  "eurl",
  "sci",
  "snc",
  "selarl",
  "sela",
  "sem",
  "scp",
  "scs",
  "sca",
  "gie",
  "llc",
  "inc",
  "ltd",
  "gmbh",
  "ag",
  "bv",
  "srl",
  "plc",
]);

const linkWords = new Set([
  "de",
  "du",
  "des",
  "la",
  "le",
  "les",
  "et",
  "and",
  "d",
  "l",
  "au",
  "aux",
  "societe",
  "compagnie",
  "etablissements",
  "association",
  "asso",
]);

// « Ets Dupont » is « Établissements Dupont ».
const abbreviations: Record<string, string> = {
  ets: "etablissements",
  ste: "societe",
  cie: "compagnie",
};

export function companyWords(value: string): string[] {
  const words = value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => abbreviations[word] ?? word);
  const kept = words.filter(
    (word) => !legalForms.has(word) && !linkWords.has(word),
  );
  return kept.length > 0 ? kept : words;
}

/**
 * Case, accents, punctuation, word order and company legal forms are ignored
 * when matching a party with a card's name or alias.
 */
export function normalizedPartyName(value: string): string {
  return [...companyWords(value)].sort().join(" ");
}

/** « CPAM du Rhône » writes short what « Caisse primaire … du Rhône » spells. */
function shortens(short: string[], long: string[]): boolean {
  return short.some((word) => {
    const span = word.length;
    if (span < 3 || long.length < span) return false;
    return long.some((_, start) => {
      const run = long.slice(start, start + span);
      if (run.map((one) => one[0]).join("") !== word) return false;
      const rest = long.toSpliced(start, span, word);
      return [...rest].sort().join(" ") === [...short].sort().join(" ");
    });
  });
}

/** « Direction X — Centre Y » is « Centre Y », when Y is said in full. */
function namesPart(whole: string, part: string): boolean {
  const parts = whole.split(/\s+[—–|-]\s+/u);
  return (
    parts.length > 1 &&
    companyWords(part).length >= 3 &&
    parts.some((one) => normalizedPartyName(one) === normalizedPartyName(part))
  );
}

/** « S.G.E. » is the acronym written out in « Société Générale d'Entretien SGE ». */
const acronym = (short: string[], long: string[]) =>
  short.length > 1 &&
  short.every((word) => word.length === 1) &&
  long.length > 1 &&
  long.includes(short.join(""));

/** « Caisse d'allocations familiales du Rhône » only adds where it is. */
function addsPlace(
  short: string[],
  long: string[],
  places: ReadonlySet<string>,
): boolean {
  const added = long.filter((word) => !short.includes(word));
  return (
    short.length >= 2 &&
    added.length > 0 &&
    added.length === long.length - short.length &&
    added.every((word) => places.has(word))
  );
}

export function companyClues(
  input: string,
  candidate: string,
  size = 0,
  places: ReadonlySet<string> = new Set(),
): NameEvidence {
  // The more companies in the space, the rarer a whole name has to be to prove anything.
  const full = Math.max(9, Math.log2(Math.max(size, 4)) + 3);
  const left = companyWords(input);
  const right = companyWords(candidate);
  const none: NameEvidence = {
    clues: [],
    reasons: [],
    clash: "none",
    generic: false,
  };
  if (!left.length || !right.length) return none;
  const shorter =
    (shortens(left, right) && left) || (shortens(right, left) && right);
  // « MMA » is also « Moto Monde Aquitaine »: three letters alone only ask.
  if (shorter && shorter.length === 1 && shorter[0]?.length === 3)
    return {
      ...none,
      clues: [clue("name", "person", Math.log2(Math.max(size, 4)) + 1)],
      reasons: ["initial"],
    };
  // « Belle Vue » is « Bellevue » without its space; « FAC » is not « CAF ».
  if (
    normalizedPartyName(input) === normalizedPartyName(candidate) ||
    left.join("") === right.join("") ||
    acronym(left, right) ||
    acronym(right, left) ||
    shorter
  )
    return {
      ...none,
      clues: [clue("name", "person", full)],
      reasons: [left.join(" ") === right.join(" ") ? "sameName" : "wordOrder"],
    };
  if (
    namesPart(input, candidate) ||
    namesPart(candidate, input) ||
    addsPlace(left, right, places) ||
    addsPlace(right, left, places)
  )
    return {
      ...none,
      clues: [clue("name", "person", full)],
      reasons: ["partialName"],
    };
  const pairs = bestPairs(left, right, false);
  const share = pairs.length / Math.max(left.length, right.length);
  // Two companies sharing no word at all are two companies.
  const base =
    share >= 0.5 ? full * share - 3 : share === 0 ? -7 : -2 * (1 - share);
  // A word left over on each side (« Dentaire » against « Médical ») is a real difference.
  const bothExtra =
    pairs.length > 0 &&
    left.length > pairs.length &&
    right.length > pairs.length;
  const bits = bothExtra ? base - 4 : base;
  return {
    ...none,
    clues: [clue("name", "person", bits, bits >= 0 ? "agree" : "disagree")],
    reasons: pairs.length ? ["partialName"] : [],
  };
}

/** Everything two names say for or against being the same party. */
