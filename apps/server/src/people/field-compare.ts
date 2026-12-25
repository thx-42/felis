import { type Clue, clue, type Level } from "./identity-clue.ts";
import { chance, type Stats } from "./identity-stats.ts";
import { isTownOf } from "./name-place.ts";
import type { Profile } from "./profile-match.ts";

type Weight = { level: Level; agree: number; disagree: number };

// Bits by field: what agreement is worth, what disagreement costs. A fixed
// trait (birth, sex, registry number) cannot differ for one person; an address
// or a phone can change. Values shared by a whole household are household clues.
const weights: Record<string, Weight> = {
  birthDate: { level: "person", agree: 12, disagree: -12 },
  birthPlace: { level: "person", agree: 3, disagree: -2 },
  sex: { level: "person", agree: 1, disagree: -9 },
  siren: { level: "person", agree: 20, disagree: -20 },
  nir: { level: "person", agree: 20, disagree: -20 },
  email: { level: "person", agree: 12, disagree: -0.5 },
  phone: { level: "person", agree: 9, disagree: -1 },
  address: { level: "household", agree: 5, disagree: -1 },
  city: { level: "household", agree: 1, disagree: -0.3 },
  employer: { level: "household", agree: 2, disagree: -0.5 },
  school: { level: "household", agree: 2, disagree: -0.5 },
  iban: { level: "household", agree: 8, disagree: -0.5 },
  account: { level: "household", agree: 6, disagree: 0 },
  plate: { level: "household", agree: 3, disagree: 0 },
  pan: { level: "person", agree: 10, disagree: 0 },
  chip: { level: "person", agree: 10, disagree: 0 },
  serial: { level: "person", agree: 8, disagree: 0 },
  receipt: { level: "household", agree: 2, disagree: 0 },
  invoice: { level: "household", agree: 2, disagree: 0 },
};
const fixed = new Set(["birthDate", "birthPlace", "sex", "siren", "nir"]);
const shared =
  /^(?:contact|info|infos|accueil|secretariat|admin|noreply|no-reply|hello|bonjour|compta|facturation|commercial|support|service|direction)@/;

/** French landlines (01 to 05, 09) ring in a home, not in a pocket. */
function weightOf(key: string, value: string): Weight | undefined {
  const base = weights[key];
  if (!base) return undefined;
  if (key === "phone" && /^33[1-59]/.test(value))
    return { level: "household", agree: 4, disagree: -0.5 };
  if (key === "email" && shared.test(value))
    return { level: "household", agree: 2, disagree: -0.2 };
  return base;
}

/** Matching values are worth less when the whole workspace shares them. */
function worth(base: number, key: string, value: string, stats: Stats) {
  const seen = stats.value(key, value);
  if (seen < 2) return base;
  return Math.min(base, Math.log2(0.9 / chance(seen, stats.size, 1 / 1000)));
}

/** « 12 allée des Tilleuls » is « 12 allée des Tilleuls, 94170 Le Perreux ». */
const addressFillers = new Set([
  "de",
  "du",
  "des",
  "la",
  "le",
  "les",
  "d",
  "l",
  "marechal",
  "general",
  "docteur",
  "president",
]);

function addressWords(value: string): string[] {
  return value
    .split(/[^\p{L}\p{N}]+/u)
    .filter(
      (word) =>
        word !== "" && !/^\d{5}$/u.test(word) && !addressFillers.has(word),
    );
}

export function sameAddress(a: string, b: string): boolean {
  if (a === b) return true;
  // The same street name in two towns is two addresses.
  const [here, there] = [a, b].map(
    (one) => /(?<!\d)\d{5}(?!\d)/u.exec(one)?.[0],
  );
  if (here && there && here !== there) return false;
  const [short, long] =
    addressWords(a).length <= addressWords(b).length
      ? [addressWords(a), addressWords(b)]
      : [addressWords(b), addressWords(a)];
  return (
    short.length >= 3 &&
    /^\d/u.test(short[0] ?? "") &&
    short.every((word) => long.includes(word))
  );
}

function sharedValues(key: string, mine: Set<string>, theirs: Set<string>) {
  if (key !== "address") return [...mine].filter((v) => theirs.has(v));
  return [...mine].filter((v) => [...theirs].some((t) => sameAddress(v, t)));
}

function typedClues(
  key: string,
  mine: Set<string>,
  theirs: Set<string>,
  stats: Stats,
) {
  const hits = sharedValues(key, mine, theirs);
  const [sample] = [...mine, ...theirs];
  const weight = weightOf(key, hits[0] ?? sample ?? "");
  if (!weight) return [];
  if (hits.length)
    return [
      clue(
        key,
        weight.level,
        worth(weight.agree, key, hits[0] ?? "", stats),
        "agree",
      ),
    ];
  if (
    key === "address" &&
    [...mine].some((a) =>
      [...theirs].some((b) => isTownOf(a, b) || isTownOf(b, a)),
    )
  )
    return [clue("city", "household", 1, "agree")];
  return weight.disagree
    ? [clue(key, weight.level, weight.disagree, "disagree")]
    : [];
}

function freeClues(
  key: string,
  mine: Set<string>,
  theirs: Set<string>,
  stats: Stats,
) {
  const hit = [...mine].find((value) => theirs.has(value));
  if (hit === undefined) return [clue(key, "person", -0.3, "disagree")];
  const unrelated = chance(stats.value(key, hit), stats.size, 1 / 200);
  return [
    clue(key, "person", Math.min(8, Math.log2(0.8 / unrelated)), "agree"),
  ];
}

/** The same value written under two different labels is a hint, not a proof. */
function crossLabels(input: Profile, candidate: Profile) {
  const other = new Map<string, string>();
  for (const [key, values] of candidate) {
    if (input.has(key) || key in weights) continue;
    for (const value of values)
      if (value.length >= 6 && /\p{L}/u.test(value)) other.set(value, key);
  }
  const found: Clue[] = [];
  for (const [key, values] of input) {
    if (candidate.has(key) || key in weights) continue;
    for (const value of values) {
      const label = other.get(value);
      if (!label) continue;
      found.push(clue(`${key} ↔ ${label}`, "person", 1.5, "agree"));
      other.delete(value);
      break;
    }
  }
  return found;
}

/** Every field the two profiles have in common, for or against. */
export function compareFields(
  input: Profile,
  candidate: Profile,
  stats: Stats,
): Clue[] {
  const clues: Clue[] = [];
  for (const [key, mine] of input) {
    const theirs = candidate.get(key);
    if (!theirs?.size || !mine.size) continue;
    clues.push(
      ...(key in weights || fixed.has(key)
        ? typedClues(key, mine, theirs, stats)
        : freeClues(key, mine, theirs, stats)),
    );
  }
  return [...clues, ...crossLabels(input, candidate)];
}
