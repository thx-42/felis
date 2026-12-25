import {
  type AgentAppearance,
  agentAppearanceSchema,
  catPalette,
  catStyles,
} from "@felis/shared";
import { traitValues } from "./cat-labels.ts";

export const catPresets = [
  {
    name: "biscuit",
    hue: 50,
    tone: "bright",
    pattern: "stripes",
    eyes: "green",
  },
  {
    name: "midnight",
    hue: 245,
    tone: "black",
    pattern: "stripes",
    eyes: "dark",
    head: "crown",
    neck: "collar",
  },
  {
    name: "mocha",
    hue: 75,
    tone: "siamese",
    pattern: "solid",
    eyes: "blue",
    head: "flower",
  },
  {
    name: "mist",
    hue: 195,
    tone: "grey",
    pattern: "stripes",
    eyes: "blue",
    face: "glasses",
    neck: "bowtie",
  },
  {
    name: "lilac",
    hue: 305,
    tone: "pastel",
    pattern: "spots",
    eyes: "violet",
    neck: "none",
  },
  {
    name: "mint",
    hue: 165,
    tone: "bright",
    pattern: "solid",
    eyes: "amber",
    neck: "collar",
  },
].map(({ name, ...look }) => ({
  name,
  appearance: agentAppearanceSchema.parse(look),
}));

const zones = [
  "style",
  "presets",
  "head",
  "face",
  "neck",
  "mood",
  "eyes",
  "hue",
  "tone",
  "pattern",
] as const;
export type Zone = (typeof zones)[number];

/** What can be changed: the minimal cat has only a coat. */
export function zonesOf(look: AgentAppearance): readonly Zone[] {
  return look.style === "minimal" ? ["style", "hue", "tone"] : zones;
}

/** Each accessory has its own colour, else the one they share. */
export const paints = {
  head: "headHue",
  face: "faceHue",
  neck: "neckHue",
} as const;
export type Worn = keyof typeof paints;
export const isWorn = (zone: Zone): zone is Worn => zone in paints;

/** Drawn in gold whatever its colour. */
export const golden: ReadonlySet<string> = new Set(["halo", "monocle"]);

/** Coats whose colour is their own. */
export const ownCoats: ReadonlySet<AgentAppearance["tone"]> = new Set([
  "black",
  "cream",
  "siamese",
  "grey",
]);

const eyeless: ReadonlySet<string> = new Set([
  "sunglasses",
  "hearts",
  "eyepatch",
]);

/** A choice of a zone: the cat it gives, and the one that shows it best in small. */
export type CatChoice = {
  id: string;
  next: AgentAppearance;
  preview: AgentAppearance;
  on: boolean;
};

export function restyled(
  look: AgentAppearance,
  style: AgentAppearance["style"],
): AgentAppearance {
  if (style === "classic") return { ...look, style };
  const tone = look.tone === "black" ? "black" : "bright";
  return { ...look, style, mood: "neutral", tone };
}

export function choicesOf(look: AgentAppearance, zone: Zone): CatChoice[] {
  const choice = (
    id: string,
    next: AgentAppearance,
    on: boolean,
    preview = next,
  ) => ({ id, next, preview, on });
  switch (zone) {
    case "style":
      return catStyles.map((style) =>
        choice(style, restyled(look, style), look.style === style),
      );
    case "presets":
      return catPresets.map(({ name, appearance }) =>
        choice(
          name,
          appearance,
          JSON.stringify(look) === JSON.stringify(appearance),
        ),
      );
    case "hue":
      return catPalette.map(({ color, hue }) =>
        choice(color, { ...look, hue }, look.hue === hue),
      );
    default: {
      const values =
        zone === "tone" && look.style === "minimal"
          ? ["bright", "black"]
          : traitValues[zone];
      return values.map((value) => {
        const next = agentAppearanceSchema.parse({ ...look, [zone]: value });
        // Eyes show open and bare; a mood shows without what would hide it.
        const bare =
          zone === "eyes" || (zone === "mood" && eyeless.has(next.face));
        return choice(value, next, look[zone] === value, {
          ...next,
          ...(bare && { face: "none" }),
          ...(zone === "eyes" && { mood: "neutral" }),
        });
      });
    }
  }
}
