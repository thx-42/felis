import { type Clue, clue } from "./identity-clue.ts";
import type { Field } from "./identity-stats.ts";
import { sexOfName } from "./name-parse.ts";
import type { Profile } from "./profile-match.ts";

const adultAge = 18;

export function isMinor(profile: Profile): boolean {
  const limit = new Date();
  limit.setFullYear(limit.getFullYear() - adultAge);
  return [...(profile.get("birthDate") ?? [])].some(
    (born) => new Date(born) > limit,
  );
}

/** What a paper calls a child: a pupil, a minor, a child of the household (never « enfant de X », true of any adult). */
const childhood =
  /^(?:une? )?(?:[ée]l[èe]ve|[ée]coli(?:er|[èe]re)|coll[ée]gien(?:ne)?|lyc[ée]en(?:ne)?|mineure?|enfant(?! de | des | d['’]| du (?!foyer))|pupil|schoolchild|minor|child(?! of (?!the household))|sch[üu]ler(?:in)?|kind(?! von )|alumn[oa]|menor|児童|生徒)(?!\p{L})/iu;

export const shownAsChild = (facts: readonly Field[]) =>
  facts.some(({ value }) => childhood.test(value.trim()));

/** « enfant inscrit »: the part a file gives someone says it too. */
export const isChildRole = (role: string | null | undefined) =>
  childhood.test((role ?? "").trim());

type Side = { names: readonly string[]; facts: readonly Field[] };
/** « Mlle », « Miss »: they tell a sex, not an age. */
const youngTitle =
  /^\s*(?:mlle|mademoiselle|miss|master|srta|señorita|fräulein)(?![\p{L}])/iu;

const addressedAsAdult = ({ names }: Side) =>
  names.some((name) => sexOfName(name) !== undefined && !youngTitle.test(name));

/**
 * One digit of difference is as likely a slip (typing, OCR) as another person:
 * worth asking about rather than a second card made without a word.
 */
export function oneDigitApart(mine: Profile, theirs: Profile): boolean {
  const written = [...(theirs.get("birthDate") ?? [])];
  return [...(mine.get("birthDate") ?? [])].some((born) =>
    written.some(
      (other) =>
        born.length === other.length &&
        [...born].filter((digit, at) => digit !== other[at]).length === 1,
    ),
  );
}

/**
 * « M. » and « Mme » are adults: a child's birth date cannot be theirs, and a
 * pupil of that name may be their child. Facing a card with no birth date, a
 * child's may be a parent's: unless the card is already shown as a child's, a
 * match is at most a question.
 */
export function ageClues(
  input: Side,
  candidate: Side,
  mine: Profile,
  theirs: Profile,
): Clue[] {
  const sides = [
    { adult: input, other: candidate, minor: isMinor(theirs) },
    { adult: candidate, other: input, minor: isMinor(mine) },
  ].filter((one) => addressedAsAdult(one.adult));
  if (sides.some((one) => one.minor))
    return [clue("age", "person", -9, "disagree")];
  const namesake = sides.some(
    ({ other }) => !addressedAsAdult(other) && shownAsChild(other.facts),
  );
  const unknown =
    isMinor(mine) && !theirs.has("birthDate") && !shownAsChild(candidate.facts);
  return namesake || unknown ? [clue("age", "person", -5, "disagree")] : [];
}
