import {
  type AgentAppearance,
  catEyes,
  catEyewear,
  catHeadwear,
  catMoods,
  catNeckwear,
  catPatterns,
  catTones,
} from "@felis/shared";

export type Trait =
  | "tone"
  | "pattern"
  | "eyes"
  | "mood"
  | "head"
  | "face"
  | "neck";

/** Every value of each trait; names come from the `avatar` catalog. */
export const traitValues = {
  tone: catTones,
  pattern: catPatterns,
  eyes: catEyes,
  mood: catMoods,
  head: catHeadwear,
  face: catEyewear,
  neck: catNeckwear,
} as const satisfies { [T in Trait]: readonly AgentAppearance[T][] };
