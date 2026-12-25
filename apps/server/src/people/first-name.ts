import type { DocumentParty } from "@felis/shared";
import { sameAddress } from "./field-compare.ts";
import type { Resolvable } from "./identity-resolve.ts";
import type { Stats } from "./identity-stats.ts";
import { isChildRole, isMinor, shownAsChild } from "./life-stage.ts";
import { matchScore } from "./name-match.ts";
import { isProfessional, parseName } from "./name-parse.ts";
import { profileOf } from "./profile-match.ts";
import { familyOf } from "./same-name.ts";

type Named = Pick<DocumentParty, "name" | "kind" | "data"> &
  Partial<Pick<DocumentParty, "role">>;

/** « Léa », alone: a cashier, a pupil, anybody. « M. DURAND » and « 田中太郎 » say more. */
export function isFirstNameOnly({ name, kind }: Named): boolean {
  const parsed = parseName(name);
  const [person] = parsed.people;
  return (
    kind === "person" &&
    !parsed.couple &&
    person?.words.length === 1 &&
    !person.sex &&
    !isProfessional(name) &&
    !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(name)
  );
}

/** Whether the document gives this first name something of its own to be known by. */
export function hasIdentifier({ data }: Named): boolean {
  const profile = profileOf(data);
  return ["email", "phone", "birthDate", "nir"].some((key) => profile.has(key));
}

const wordOf = (name: string) => parseName(name).people[0]?.words[0] ?? "";

type Home = "same" | "apart" | "unknown";

/** Whether two cards bear one family name, and what their addresses say of it. */
function kin(one: Resolvable, other: Resolvable): Home | undefined {
  const families = (card: Resolvable) =>
    card.names.flatMap((name) => familyOf(name) ?? []);
  const theirs = families(other);
  if (!families(one).some((family) => theirs.includes(family))) return;
  const [here, there] = [one, other].map(({ facts }) => [
    ...(profileOf(facts).get("address") ?? []),
  ]);
  if (!here?.length || !there?.length) return "unknown";
  return here.some((a) => there.some((b) => sameAddress(a, b)))
    ? "same"
    : "apart";
}

/** The cards known by a full name in which this word is not the family's. */
function called<T extends Resolvable>(word: string, candidates: readonly T[]) {
  return candidates.filter(
    (card) =>
      card.kind === "person" &&
      card.names.some((name) => {
        const words = parseName(name).people[0]?.words ?? [];
        return (
          words.length >= 2 && words.includes(word) && familyOf(name) !== word
        );
      }),
  );
}

/** The strongest tie to any of these cards; undefined when there is none. */
function closest(card: Resolvable, others: readonly Resolvable[]) {
  const ties = others
    .filter((other) => other !== card)
    .map((other) => kin(card, other));
  return (["same", "unknown"] as const).find((home) => ties.includes(home));
}

/**
 * Who a lone first name is, from the company it keeps in the document: a
 * relative named in full or, when nobody is, every other first name being of
 * one family. That is worth a question. With a second sign (one known home,
 * « Élève », a first name a person already confirmed) it tells who it is.
 */
export function relativeCalled<T extends Resolvable>(
  party: Named,
  candidates: readonly T[],
  document: {
    /** Cards named in full here, those only asked about included. */
    named: readonly T[];
    /** Among them, the ones known for sure: a doubt tells nothing of a third. */
    linked: readonly T[];
    firstNames: readonly string[];
  },
  stats: Stats,
) {
  const word = wordOf(party.name);
  const fellows = [...new Set(document.firstNames.map(wordOf))]
    .filter((one) => one !== word)
    .map((one) => called(one, candidates));
  // Someone named in full too would not be called by a first name beside it.
  const free = candidates.filter((one) => !document.named.includes(one));
  const company = document.named.some((one) => one.kind === "person");
  const child =
    isChildRole(party.role) ||
    shownAsChild(party.data) ||
    isMinor(profileOf(party.data));
  const found = called(word, free).flatMap((card) => {
    const anchor = closest(card, document.linked);
    // The full names say which family this is: first names add to it, and
    // cannot say another.
    const ties =
      company && anchor !== "same"
        ? []
        : fellows.map((cards) => closest(card, cards));
    const together = ties.length > 0 && ties.every(Boolean);
    if (!anchor && !together) return [];
    const compared = matchScore(party, card, stats);
    if (compared.clues.some((one) => one.bits <= -6)) return [];
    const signs =
      Number(anchor === "same") +
      // Three first names of one home by chance is out of the question.
      (ties.every((home) => home === "same") ? Math.min(2, ties.length) : 0) +
      // A pupil or a child beside a relative is no salesman who shares the name,
      // even while the address of one of them is not known yet.
      (child ? 2 : 0) +
      Number(card.names.some((name) => isFirstNameOnly({ ...party, name })));
    const sure = signs >= 2 && !compared.different.includes("age");
    return [{ card, compared, sure }];
  });
  // Two relatives of one first name: nothing here tells which.
  return found.length === 1 ? found[0] : undefined;
}
