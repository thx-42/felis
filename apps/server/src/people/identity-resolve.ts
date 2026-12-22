import type { DocumentParty } from "@felis/shared";
import { fold } from "../documents/fold.ts";
import { birthNames } from "./birth-name.ts";
import { clue } from "./identity-clue.ts";
import { type Field, statsOf } from "./identity-stats.ts";
import { oneDigitApart } from "./life-stage.ts";
import { type MatchCandidate, matchScore } from "./name-match.ts";
import { parseName } from "./name-parse.ts";
import { profileOf } from "./profile-match.ts";
import { sameFullName } from "./same-name.ts";

export type Resolvable = MatchCandidate & {
  kind: "person" | "company";
  /** Names the card is being asked about, not yet confirmed: they rank, never link. */
  pending?: string[];
  /** Named here with someone of their household, at one address (`companions`). */
  companion?: boolean;
};
export type Ranked<T extends Resolvable> = ReturnType<typeof matchScore> & {
  candidate: T;
  provisional?: boolean;
};

/** A reading with only a family name is a man or a woman of that family. */
const exclusive = clue("exclusive", "person", 3.5);

/** Two people of one home are named together again: it is that household. */
const together = clue("companion", "person", 6);

/** Sharing these does not make two cards rivals for the same reading. */
const weakShared = new Set(["address", "sex", "sexGuess"]);

/** The best score, by the names in use or by the name either was born with. */
function scoreByAnyName(
  input: Parameters<typeof matchScore>[0],
  candidate: Resolvable,
  stats: Parameters<typeof matchScore>[2],
  extra: Parameters<typeof matchScore>[3],
) {
  let best = matchScore(input, candidate, stats, extra);
  if (input.kind === "company") return best;
  const tries = [
    ...birthNames(candidate.names, candidate.facts).map((name) => ({
      input,
      // Same person, same civility: only the family name changes.
      names: [name],
    })),
    ...birthNames([input.name], input.data).map((name) => ({
      input: { ...input, name },
      names: candidate.names,
    })),
  ];
  for (const one of tries) {
    const other = matchScore(
      one.input,
      { ...candidate, names: one.names },
      stats,
      extra,
    );
    if (other.logit > best.logit) best = other;
  }
  return best;
}

function rank<T extends Resolvable>(
  name: string,
  party: { kind: DocumentParty["kind"]; data: Field[] },
  eligible: readonly T[],
): Ranked<T>[] {
  const stats = statsOf(eligible);
  const input = { name, kind: party.kind, data: party.data };
  const all: Ranked<T>[] = eligible.map((candidate) => {
    const extra = candidate.companion ? [together] : [];
    const base = scoreByAnyName(input, candidate, stats, extra);
    if (!candidate.pending?.length) return { candidate, ...base };
    const asked = matchScore(
      input,
      { ...candidate, names: [...candidate.names, ...candidate.pending] },
      stats,
      extra,
    );
    return asked.logit > base.logit
      ? { candidate, ...asked, provisional: true }
      : { candidate, ...base };
  });
  const [top] = [...all].sort((a, b) => b.logit - a.logit);
  // The only card of that family that may be this man or woman: it joins them.
  const rivals = all.filter(
    (other) =>
      other !== top &&
      other.shared.some((k) => top?.shared.includes(k) && !weakShared.has(k)) &&
      !other.different.includes("sex") &&
      !other.different.includes("sexGuess") &&
      // A child is not the adult « M. » or « Mme » of the household.
      !other.different.includes("age"),
  );
  const sexKnown = (one: typeof top) =>
    one?.shared.includes("sex") || one?.shared.includes("sexGuess");
  if (
    top?.generic &&
    sexKnown(top) &&
    !rivals.length &&
    !top.different.includes("address") &&
    (top.shared.includes("address") ||
      party.data.some((item) => /adresse|address/iu.test(item.key))) &&
    bareIsFamily(name, top.candidate.names)
  )
    all[all.indexOf(top)] = {
      candidate: top.candidate,
      ...matchScore(input, top.candidate, stats, [exclusive]),
    };
  return all;
}

/** « M. DELMAS » is a family name; « Mme Julie » facing « MARTIN Julie » is only a first name. */
function bareIsFamily(name: string, cardNames: readonly string[]): boolean {
  const word = parseName(name).people[0]?.words[0];
  const families = cardNames.flatMap(
    (one) => parseName(one).people[0]?.family ?? [],
  );
  return !families.length || (!!word && families.includes(word));
}

/** What settles who someone is, apart from how they are written. */
const identifiers = [
  "email",
  "phone",
  "birthDate",
  "nir",
  "siren",
  "iban",
  "companion",
];
/** A registration number written alike is one company, even with a wrong check digit. */
const registration = /\b(?:siren|siret|tva|vat)\b/u;
const identifies = (field: string) =>
  identifiers.includes(field) || registration.test(field);
/** Clues that do not tell people of one name apart. */
const weakClues = new Set(["sex", "sexGuess", "initial", "exclusive", "extra"]);

/**
 * A link needs a firm word of the name (not a mere initial, a sex or "the only
 * man of the family"), and the same full name somewhere else needs an
 * identifier: otherwise it is a question, never a silent merge.
 */
function mayLink(result: ReturnType<typeof matchScore>, name: string): boolean {
  // « M. DELMAS » says no first name that could contradict the only man of the
  // family; « M. DELMAS Hugo » might be his son.
  const bare = (parseName(name).people[0]?.words.length ?? 0) <= 1;
  const firm = result.clues.some(
    (one) =>
      one.outcome === "agree" &&
      one.level === "person" &&
      one.bits >= 2 &&
      (!weakClues.has(one.field) || (bare && one.field === "exclusive")) &&
      !identifiers.includes(one.field),
  );
  const moved =
    (result.different.includes("address") ||
      result.different.includes("city")) &&
    !result.shared.some(identifies);
  // « Bob Martin » with Alice Martin's e-mail is her husband as well as a typo:
  // "unknown" is a differing word not known to be a first or a family name.
  const contradicted = [
    "given",
    "family",
    "unknown",
    "sex",
    "age",
    "title",
  ].some((field) => result.different.includes(field));
  return (firm || result.shared.some(identifies)) && !moved && !contradicted;
}

/**
 * The same first and family name with nothing solid against it is at least a
 * question: a second card of the same name would be made without a word.
 */
function deservesQuestion(
  result: ReturnType<typeof matchScore>,
  slip: boolean,
): boolean {
  return (
    result.reasons.includes("sameName") &&
    ["given", "family"].every((field) => result.shared.includes(field)) &&
    !result.clues.some(
      (one) => one.bits <= -6 && !(slip && one.field === "birthDate"),
    )
  );
}

/** Clues that say « another one », even under the very same name. */
const proves = (field: string) =>
  ["birthDate", "nir", "siren"].includes(field) || registration.test(field);

/**
 * « Tom Azur » is the card of that name before being a nickname of « Thomas
 * Azur »: the one card written alike wins, unless the file proves otherwise.
 */
function writtenAlike<T extends Resolvable>(
  name: string,
  close: readonly Ranked<T>[],
  linkAt: number,
): Ranked<T> | undefined {
  const alike = close.filter((one) =>
    one.candidate.names.some((other) =>
      one.candidate.kind === "company"
        ? fold(other) === fold(name)
        : sameFullName(other, name),
    ),
  );
  const [only] = alike;
  if (!only || alike.length > 1 || only.score < linkAt) return;
  if (only.different.some(proves)) return;
  const rivalKnown = close.some(
    (one) => one !== only && one.shared.some(identifies),
  );
  return rivalKnown ? undefined : only;
}

/**
 * The card a party most likely is, if any is likely enough to be worth a link
 * (`score >= linkAt`) or a question (score from 50).
 */
export function bestCandidate<T extends Resolvable>(
  name: string,
  party: { kind: DocumentParty["kind"]; data: Field[] },
  candidates: readonly T[],
  linkAt: number,
): Ranked<T> | undefined {
  const eligible = candidates.filter(
    (c) => (c.kind === "company") === (party.kind === "company"),
  );
  const ranked = rank(name, party, eligible)
    .map((result) =>
      mayLink(result, name) && !result.provisional
        ? result
        : { ...result, score: Math.min(result.score, linkAt - 1) },
    )
    .map((result) =>
      result.score < 50 &&
      deservesQuestion(
        result,
        oneDigitApart(profileOf(party.data), profileOf(result.candidate.facts)),
      )
        ? { ...result, score: 50 }
        : result,
    )
    .filter((result) => result.score >= 50)
    .sort(
      (a, b) =>
        b.logit - a.logit ||
        (a.candidate.names[0] ?? "").localeCompare(b.candidate.names[0] ?? ""),
    );
  const [best, second] = ranked;
  if (!best) return;
  // Two cards almost as likely: a link would be a coin toss.
  if (second && best.logit - second.logit < 3) {
    const close = ranked.filter((one) => best.logit - one.logit < 3);
    const named = writtenAlike(name, close, linkAt);
    if (named) return named;
    best.score = Math.min(best.score, linkAt - 1);
    best.reasons.push("ambiguous");
  }
  return best;
}

export type Decision = "link" | "ask" | "new";

export function decide(
  best: Ranked<Resolvable> | undefined,
  linkAt: number,
  kind: DocumentParty["kind"],
): Decision {
  if (!best) return "new";
  if (best.score >= linkAt) return "link";
  const askable =
    kind === "person" ||
    best.shared.length > 0 ||
    best.reasons.includes("ambiguous");
  return askable ? "ask" : "new";
}
