import { z } from "zod";

export const catStyles = ["classic", "minimal"] as const;
export const catTones = [
  "bright",
  "pastel",
  "grey",
  "black",
  "cream",
  "siamese",
] as const;
export const catPatterns = ["solid", "stripes", "spots", "patch"] as const;
export const catEyes = [
  "dark",
  "amber",
  "green",
  "blue",
  "copper",
  "violet",
] as const;
export const catMoods = [
  "neutral",
  "happy",
  "laughing",
  "wink",
  "sad",
  "puzzled",
  "focused",
  "grumpy",
  "surprised",
  "asleep",
] as const;
export const catHeadwear = [
  "none",
  "hat",
  "top_hat",
  "crown",
  "headband",
  "flower",
  "beanie",
  "beret",
  "halo",
  "cap",
] as const;
export const catEyewear = [
  "none",
  "glasses",
  "sunglasses",
  "monocle",
  "hearts",
  "headset",
  "eyepatch",
] as const;
export const catNeckwear = [
  "none",
  "bowtie",
  "collar",
  "scarf",
  "bandana",
  "tie",
] as const;

const hue = z.number().int().min(0).max(359);

/** The colours offered for coats and accessories: oklch hues, with a colour key the front translates. */
export const catPalette = [
  { color: "red", hue: 25 },
  { color: "ginger", hue: 50 },
  { color: "amber", hue: 75 },
  { color: "yellow", hue: 100 },
  { color: "green", hue: 140 },
  { color: "mint", hue: 165 },
  { color: "turquoise", hue: 195 },
  { color: "blue", hue: 245 },
  { color: "indigo", hue: 275 },
  { color: "violet", hue: 305 },
  { color: "pink", hue: 345 },
] as const;

const fields = {
  style: z.enum(catStyles),
  hue,
  tone: z.enum(catTones),
  pattern: z.enum(catPatterns),
  eyes: z.enum(catEyes),
  mood: z.enum(catMoods),
  head: z.enum(catHeadwear),
  face: z.enum(catEyewear),
  neck: z.enum(catNeckwear),
  /** Hue of the accessories that have none of their own. */
  accent: hue,
};

/** The own hue of what is worn on the head, the eyes and the neck. */
const paints = { headHue: hue, faceHue: hue, neckHue: hue };

/** Defaults keep the files written with only a hue and a pattern valid. */
export const agentAppearanceSchema = z.strictObject({
  ...fields,
  style: fields.style.default("classic"),
  tone: fields.tone.default("bright"),
  eyes: fields.eyes.default("dark"),
  mood: fields.mood.default("neutral"),
  head: fields.head.default("none"),
  face: fields.face.default("none"),
  neck: fields.neck.default("none"),
  accent: fields.accent.default(250),
  headHue: paints.headHue.optional(),
  faceHue: paints.faceHue.optional(),
  neckHue: paints.neckHue.optional(),
});

/** Only the traits that change: no default must overwrite the others. */
export const appearanceChangeSchema = z
  .strictObject({ ...fields, ...paints })
  .partial();

export type AgentAppearance = z.infer<typeof agentAppearanceSchema>;
export type AppearanceChange = z.infer<typeof appearanceChangeSchema>;
