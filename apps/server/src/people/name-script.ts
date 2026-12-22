import anyAscii from "any-ascii";
import { fold } from "../documents/fold.ts";

const latin = /\p{Script=Latin}/u;
const nonLatin = /[^\p{Script=Latin}\p{N}\s'.-]/u;

/** A word written in Arabic, Cyrillic, Greek, Han… rather than in Latin letters. */
export function isForeignScript(word: string): boolean {
  return nonLatin.test(word) && !latin.test(word);
}

function consonants(word: string): string {
  return word.replaceAll(/[aeiouy]/gu, "");
}

/**
 * « محمد » against « Mohamed », « Александр » against « Alexandr »: the word is
 * romanised, then compared by its consonants when both sides lose the vowels.
 */
export function sameAcrossScripts(a: string, b: string): boolean {
  if (isForeignScript(a) === isForeignScript(b)) return false;
  const left = fold(anyAscii(a)).replaceAll(" ", "");
  const right = fold(anyAscii(b)).replaceAll(" ", "");
  if (left.length < 3 || right.length < 3) return false;
  return left === right || consonants(left) === consonants(right);
}
