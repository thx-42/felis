/**
 * One piece of evidence, in bits (log2 of a likelihood ratio). A *household*
 * clue is shared by people who live or work together (address, family name,
 * landline, joint account); only a *person* clue tells people of one household
 * apart. Household clues alone never link two cards.
 */
export type Level = "person" | "household";
export type Clue = {
  field: string;
  level: Level;
  bits: number;
  /** A word that disagrees, or a trait that only one of the two carries. */
  outcome: "agree" | "disagree";
};

export const clue = (
  field: string,
  level: Level,
  bits: number,
  outcome: Clue["outcome"] = bits >= 0 ? "agree" : "disagree",
): Clue => ({ field, level, bits: Math.round(bits * 100) / 100, outcome });
