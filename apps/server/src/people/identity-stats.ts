import { parseName } from "./name-parse.ts";
import { profileOf } from "./profile-match.ts";

export type Field = { key: string; value: string };

/** What the workspace already knows: how common a word or a value is. */
export type Stats = {
  /** How many cards there are of the kind compared. */
  size: number;
  /** How many cards carry this word in a name. */
  word(word: string): number;
  /** How many cards carry this value under this (normalized) field. */
  value(key: string, value: string): number;
};

/** A word seen nowhere is worth about a thousandth of the population. */
const smoothing = 20;

/** The chance two unrelated people share a trait seen `count` times in `size` cards. */
export function chance(count: number, size: number, prior: number): number {
  return (count + smoothing * prior) / (size + smoothing);
}

type Card = { names: readonly string[]; facts: readonly Field[] };

export function statsOf(cards: readonly Card[]): Stats {
  const words = new Map<string, number>();
  const values = new Map<string, number>();
  for (const card of cards) {
    const seen = new Set(
      card.names.flatMap((name) =>
        parseName(name).people.flatMap((one) => one.words),
      ),
    );
    for (const word of seen) words.set(word, (words.get(word) ?? 0) + 1);
    for (const [key, set] of profileOf(card.facts))
      for (const value of set) {
        const token = JSON.stringify([key, value]);
        values.set(token, (values.get(token) ?? 0) + 1);
      }
  }
  return {
    size: cards.length,
    word: (word) => words.get(word) ?? 0,
    value: (key, value) => values.get(JSON.stringify([key, value])) ?? 0,
  };
}
