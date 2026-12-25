import { generationOf, parseName } from "./name-parse.ts";

/** The same words, whatever their order, case, accents or civility. */
export function sameWords(left: string, right: string): boolean {
  const words = (name: string) =>
    new Set(parseName(name).people.flatMap((one) => one.words));
  const a = words(left);
  const b = words(right);
  return a.size > 0 && a.size === b.size && [...a].every((w) => b.has(w));
}

/** A first and a family name written alike, not a father facing his son. */
export function sameFullName(left: string, right: string): boolean {
  const [a, b] = [parseName(left), parseName(right)];
  const [one, other] = [a.people[0], b.people[0]];
  return (
    !a.couple &&
    !b.couple &&
    (one?.words.length ?? 0) >= 2 &&
    !(one?.sex && other?.sex && one.sex !== other.sex) &&
    generationOf(left) === generationOf(right) &&
    sameWords(left, right)
  );
}

/** The family words of a name: in capitals, else the last one (« Given Family »). */
export function familyOf(name: string): string | undefined {
  const person = parseName(name).people[0];
  if (!person || (person.words.length < 2 && !person.sex)) return undefined;
  return person.family.length ? person.family.join(" ") : person.words.at(-1);
}
