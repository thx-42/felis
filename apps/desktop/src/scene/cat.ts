import type { AgentAppearance } from "@felis/shared";
import { catPaths, drawCat } from "../../../web/src/avatar/cat.ts";

const plain = {
  style: "classic",
  tone: "bright",
  pattern: "stripes",
  eyes: "dark",
  mood: "neutral",
  head: "none",
  face: "none",
  neck: "none",
  accent: 250,
} as const satisfies Omit<AgentAppearance, "hue">;

/** The cat of the landscape, and those who live in the houses. */
export const guideCat: AgentAppearance = { ...plain, hue: 275 };
export const family: readonly [AgentAppearance, AgentAppearance] = [
  { ...plain, hue: 50 },
  { ...plain, hue: 140, style: "minimal" },
];

/** A cat is 16 units wide; two pixels each in the landscape. */
export const catSize = 32;

export type CatSprite = {
  image: HTMLCanvasElement;
  /** Every pixel of the cat, for the moments it gathers from elsewhere. */
  dots: { x: number; y: number; color: string }[];
};

const sprites = new Map<string, CatSprite>();

/** The web app's own drawing, reduced to the pixels of the landscape. */
export function catSprite(look: AgentAppearance, asleep = false): CatSprite {
  const shown = asleep ? { ...look, mood: "asleep" as const } : look;
  const key = JSON.stringify(shown);
  const known = sprites.get(key);
  if (known) return known;
  const image = document.createElement("canvas");
  image.width = catSize;
  image.height = catSize;
  const g = image.getContext("2d", { willReadFrequently: true });
  if (g === null) throw new Error("This page cannot draw");
  g.scale(2, 2);
  g.translate(0, 1.5);
  for (const shape of catPaths(drawCat(shown))) {
    g.fillStyle = shape.fill;
    g.fill(new Path2D(shape.d));
  }
  const { data } = g.getImageData(0, 0, catSize, catSize);
  const dots: CatSprite["dots"] = [];
  for (let index = 0; index < catSize * catSize; index++) {
    const [r, green, b, alpha = 0] = data.subarray(index * 4, index * 4 + 4);
    if (alpha <= 120) continue;
    dots.push({
      x: index % catSize,
      y: Math.floor(index / catSize),
      color: `rgb(${r},${green},${b})`,
    });
  }
  const sprite = { image, dots };
  sprites.set(key, sprite);
  return sprite;
}
