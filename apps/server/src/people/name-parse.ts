import { fold } from "../documents/fold.ts";

export type Sex = "m" | "f";
export type ParsedPerson = {
  sex?: Sex;
  /** Folded words without civility or particles, in written order. */
  words: string[];
  /** Words written in capitals in a name that also has lower-case ones. */
  family: string[];
  /** The name as written, and without its civility. */
  label: string;
  bare: string;
};
export type ParsedName = { people: ParsedPerson[]; couple: boolean };

// Civilities, already folded (no accent, no dot, lower case), by language.
const male = new Set([
  "m",
  "mr",
  "mister",
  "monsieur",
  "sir",
  "herr",
  "sr",
  "senor",
  "don",
  "signor",
  "sig",
  "السيد",
  "سيد",
  "الاستاذ",
]);
const female = new Set([
  "mme",
  "mm",
  "madame",
  "mrs",
  "ms",
  "miss",
  "mlle",
  "mademoiselle",
  "frau",
  "fraulein",
  "sra",
  "senora",
  "srta",
  "senorita",
  "dona",
  "signora",
  "sig ra",
  "السيدة",
  "سيدة",
  "الانسة",
  "الاستاذة",
]);
const neutral = new Set([
  "dr",
  "docteur",
  "doctor",
  "doctora",
  "dra",
  "pr",
  "prof",
  "professeur",
  "professor",
  "me",
  "maitre",
  "mx",
  "ing",
  "dott",
  "dottor",
]);
const particles = new Set([
  "de",
  "du",
  "des",
  "la",
  "le",
  "les",
  "d",
  "l",
  "van",
  "von",
  "der",
  "den",
  "di",
  "da",
  "del",
  "dos",
  "das",
]);
// East Asian honorifics follow the name: 王先生, 山田様.
const suffixes: [RegExp, Sex | undefined][] = [
  [/\s*(?:先生|先生们)$/u, "m"],
  [/\s*(?:女士|小姐|夫人|太太)$/u, "f"],
  [/\s*(?:様|さん|殿|君|氏)$/u, undefined],
];
// Arabic « و » is glued to the next word: « السيد والسيدة العلوي ».
const joiner = /\s+(?:et|and|und|y)\s+|\s*&\s*|\s+و(?=الس)/iu;

function civility(word: string, rest: number): Sex | "none" | undefined {
  const key = fold(word);
  if (female.has(key)) return "f";
  if (male.has(key) && rest > 0) return "m";
  if (neutral.has(key) && rest > 0) return "none";
  return undefined;
}

function stripTitles(tokens: string[], whole: boolean) {
  let sex: Sex | undefined;
  let index = 0;
  while (index < tokens.length - (whole ? 0 : 1)) {
    const found = civility(
      tokens[index] ?? "",
      whole ? 1 : tokens.length - index - 1,
    );
    if (!found) break;
    if (found !== "none") sex = found;
    index += 1;
  }
  return { sex, rest: tokens.slice(index) };
}

// « BEN ALI » and « BENALI », « EL AMRANI » and « ELAMRANI »: one family name.
export const prefixes = new Set([
  "ben",
  "bin",
  "ibn",
  "el",
  "al",
  "abou",
  "abu",
  "ait",
  "ould",
]);

function glue(words: readonly string[]): string[] {
  const out: string[] = [];
  for (let at = 0; at < words.length; at += 1) {
    const word = words[at] ?? "";
    const next = words[at + 1];
    if (prefixes.has(word) && next && next.length > 1) {
      out.push(word + next);
      at += 1;
    } else out.push(word);
  }
  return out;
}

function person(raw: string, whole = false): ParsedPerson {
  let text = raw.normalize("NFKC").trim();
  if (generationOf(text)) text = text.replace(generationMarker, "");
  let sex: Sex | undefined;
  for (const [pattern, value] of suffixes) {
    if (pattern.test(text)) {
      text = text.replace(pattern, "");
      sex = value ?? sex;
    }
  }
  const titled = stripTitles(text.split(/\s+/).filter(Boolean), whole);
  sex = titled.sex ?? sex;
  const joined = titled.rest.join("");
  if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(joined)) {
    // Written without spaces, or with one between family and given name.
    return {
      ...(sex ? { sex } : {}),
      words: [fold(joined)],
      family: [],
      label: text,
      bare: titled.rest.join(" "),
    };
  }
  const words: string[] = [];
  const family: string[] = [];
  const mixed =
    titled.rest.some((word) => /\p{Ll}/u.test(word)) &&
    titled.rest.some((word) => /^\p{Lu}{2,}$/u.test(word));
  // « M. LE Minh »: a lone word in capitals is the family name, even if it looks like a particle.
  const capitals = titled.rest.filter((word) => /^\p{Lu}{2,}$/u.test(word));
  for (const [at, token] of titled.rest.entries()) {
    const loneFamily = mixed && capitals.length === 1 && capitals[0] === token;
    // « L. Giraud »: a letter and a dot is an initial, not the particle « l ».
    const initial = /^\p{L}\.$/u.test(token);
    // « Jean-Pierre » is one first name, not « Jean » and an extra word.
    const last = at === titled.rest.length - 1 && titled.rest.length > 1;
    if (
      /^\p{Lu}\p{Ll}+(?:-\p{Lu}?\p{Ll}+)+$/u.test(token) &&
      (!last || mixed)
    ) {
      words.push(fold(token));
      continue;
    }
    for (const word of fold(token).split(" ")) {
      if (!word || (particles.has(word) && !initial && !loneFamily)) continue;
      words.push(word);
    }
  }
  const glued = glue(words);
  words.splice(0, words.length, ...glued);
  if (mixed)
    for (const word of titled.rest)
      if (/^\p{Lu}{2,}$/u.test(word))
        family.push(...fold(word).split(" ").filter(Boolean));
  const gluedFamily = glue(family);
  family.splice(0, family.length, ...gluedFamily);
  return {
    ...(sex ? { sex } : {}),
    words,
    family,
    label: text,
    bare: titled.rest.join(" "),
  };
}

function startsWithTitle(part: string) {
  const first = part.trim().split(/\s+/)[0] ?? "";
  return civility(first, 1) !== undefined;
}

/**
 * A person's name, with its civility turned into a sex, and "M. et Mme X" or
 * "Jean et Marie Dupont" turned into two people who share the family name.
 */
export function parseName(raw: string): ParsedName {
  const parts = raw.split(joiner).filter((part) => part.trim());
  const last = parts.at(-1) ?? "";
  const pair =
    parts.length === 2 &&
    (parts.some(startsWithTitle) || last.trim().split(/\s+/).length >= 2);
  if (!pair) return { people: [person(raw)], couple: false };
  const people = parts.map((part, index) =>
    person(part, index < parts.length - 1),
  );
  const shared = people.at(-1);
  if (!shared) return { people: [person(raw)], couple: false };
  const familyWords = shared.family.length
    ? shared.family
    : shared.words.slice(-1);
  const written = shared.bare.split(/\s+/);
  const familyText = shared.family.length
    ? written.filter((word) => /^\p{Lu}{2,}$/u.test(word)).join(" ")
    : (written.at(-1) ?? "");
  const [husband] = people;
  const given = shared.words.filter((word) => !familyWords.includes(word));
  if (
    people.length === 2 &&
    husband?.sex === "m" &&
    husband.words.length === 0 &&
    shared.sex === "f" &&
    given.length > 0
  ) {
    // « M. et Mme Jean DURAND »: Jean is the husband; she has no first name.
    const firstName = written.filter((word) => !familyText.includes(word));
    husband.words = [...given, ...familyWords];
    husband.label = `${husband.label} ${firstName.join(" ")} ${familyText}`;
    shared.words = [...familyWords];
    shared.label = `${shared.label.split(/\s+/)[0] ?? ""} ${familyText}`;
    return { people, couple: true };
  }
  for (const one of people.slice(0, -1)) {
    if (one.words.length === 1 && !one.family.length)
      one.words = [...one.words, ...familyWords];
    else if (one.words.length) continue;
    else one.words = [...familyWords];
    one.label = `${one.label} ${familyText}`.trim();
  }
  return { people, couple: true };
}

/** The sex a name states by its civility, if any. */
const generationMarker =
  /\s\(?(fils|junior|jr|jun|père|pere|senior|sr|sen)\.?\)?\s*$/iu;
const sons = new Set(["fils", "junior", "jr", "jun"]);

/** « Jean DURAND (fils) » and « Jean DURAND père » are two people sharing a name. */
export function generationOf(raw: string): "son" | "father" | undefined {
  const found = generationMarker.exec(raw.trim());
  const word = found?.[1];
  if (!word || raw.trim().split(/\s+/u).length < 3) return undefined;
  return sons.has(fold(word)) ? "son" : "father";
}

/** « Dr Karim Rossi »: a professional title, not an ordinary civility. */
export function isProfessional(raw: string): boolean {
  const [first, ...rest] = raw.trim().split(/\s+/u);
  return rest.length > 0 && neutral.has(fold(first ?? ""));
}

export function sexOfName(raw: string): Sex | undefined {
  const parsed = parseName(raw);
  return parsed.couple ? undefined : parsed.people[0]?.sex;
}

/** « 田中 太郎 様 » is written « 田中 太郎 » on a card: the honorific is no name. */
export function withoutHonorific(raw: string): string {
  let text = raw.trim();
  for (const [pattern] of suffixes) text = text.replace(pattern, "");
  return text.trim() || raw.trim();
}
