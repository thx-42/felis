import { prefixes } from "./name-parse.ts";

/** « benmartin » read against « ben », « martin »: the prefix was a first name, not part of the family. */
export function splitGlued(words: string[], other: string[]): string[] {
  return words.flatMap((word) => {
    const prefix = [...prefixes].find(
      (one) => word.startsWith(one) && word.length > one.length,
    );
    const rest = prefix ? word.slice(prefix.length) : "";
    return prefix && other.includes(prefix) && other.includes(rest)
      ? [prefix, rest]
      : [word];
  });
}
