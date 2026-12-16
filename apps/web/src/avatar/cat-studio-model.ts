import {
  agentAppearanceSchema,
  catPalette,
  randomAppearance,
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

export const studioOptions = traitValues;
export { catPalette, randomAppearance };
