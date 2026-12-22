import { fold } from "../documents/fold.ts";
import type { Field } from "./identity-stats.ts";
import { parseName } from "./name-parse.ts";

export const birthNameKey = "Nom de naissance";
const birthNameKeys =
  /^(?:nom de (?:naissance|jeune fille)|birth name|maiden name|name at birth|geburtsname|apellido de soltera|nombre de soltera|旧姓|曾用名)$/u;

/** « Julie VIDAL », born MARCHAND, is also « Julie MARCHAND ». */
export function birthNames(
  names: readonly string[],
  fields: readonly Field[],
): string[] {
  const born = fields.flatMap(({ key, value }) =>
    birthNameKeys.test(fold(key)) && value.trim() ? [value.trim()] : [],
  );
  if (!born.length) return [];
  const given = names.flatMap((name) => {
    const person = parseName(name).people[0];
    if (!person || person.words.length < 2) return [];
    const family = person.family.length
      ? person.family
      : person.words.slice(-1);
    const first = person.words.filter((word) => !family.includes(word));
    return first.length ? [first.join(" ")] : [];
  });
  return [...new Set(given)].flatMap((first) =>
    born.map((family) => `${first} ${family}`),
  );
}
