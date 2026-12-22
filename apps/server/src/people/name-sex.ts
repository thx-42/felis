import genderDetection from "gender-detection-from-name";
import { parseName, type Sex } from "./name-parse.ts";

/**
 * The sex a first name suggests ("Claire" a woman, "Pierre" a man), only when
 * the party has a first name next to a family name. It is a soft clue: some
 * names fit both, and a civility always wins.
 */
export function guessSexByGivenName(raw: string): Sex | undefined {
  const person = parseName(raw).people[0];
  if (!person || person.sex) return undefined;
  const family = new Set(person.family);
  const given = person.words.filter((word) => !family.has(word));
  if (person.words.length < 2 || given.length === 0) return undefined;
  const first = family.size > 0 ? given[0] : person.words[0];
  if (!first || first.length < 3) return undefined;
  const sex = genderDetection.getGender(first);
  return sex === "male" ? "m" : sex === "female" ? "f" : undefined;
}
