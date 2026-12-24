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

/** The cat of the landscape, and those who wait in front of the houses. */
export const guideCat: AgentAppearance = { ...plain, hue: 275 };
export const family: readonly AgentAppearance[] = [
  { ...plain, hue: 50 },
  { ...plain, hue: 75, tone: "siamese", pattern: "solid", eyes: "blue" },
];

/** How many of the landscape's pixels a cat takes: two for each of its units. */
export const catSize = 32;

/** The web app's own drawing, `scale` screen pixels for one of the landscape. */
function rasterize(look: AgentAppearance, scale: number): HTMLCanvasElement {
  const image = document.createElement("canvas");
  image.width = catSize * scale;
  image.height = catSize * scale;
  const g = image.getContext("2d");
  if (g === null) throw new Error("This page cannot draw");
  g.scale(2 * scale, 2 * scale);
  g.translate(0, 1.5);
  for (const shape of catPaths(drawCat(look))) {
    g.fillStyle = shape.fill;
    g.fill(new Path2D(shape.d));
  }
  return image;
}

const images = new Map<string, HTMLCanvasElement>();

export function catImage(
  look: AgentAppearance,
  scale: number,
  asleep = false,
): HTMLCanvasElement {
  const shown = asleep ? { ...look, mood: "asleep" as const } : look;
  const key = `${scale}${JSON.stringify(shown)}`;
  const image = images.get(key) ?? rasterize(shown, scale);
  images.set(key, image);
  return image;
}

export type Dot = { x: number; y: number; color: string };
let dots: Dot[] | undefined;

/** Every pixel of the guide, for the moments it gathers from elsewhere. */
export function guideDots(): Dot[] {
  if (dots !== undefined) return dots;
  const g = rasterize(guideCat, 1).getContext("2d");
  if (g === null) throw new Error("This page cannot draw");
  const { data } = g.getImageData(0, 0, catSize, catSize);
  dots = [];
  for (let index = 0; index < catSize * catSize; index++) {
    const [r, green, b, alpha = 0] = data.subarray(index * 4, index * 4 + 4);
    if (alpha <= 120) continue;
    dots.push({
      x: index % catSize,
      y: Math.floor(index / catSize),
      color: `rgb(${r},${green},${b})`,
    });
  }
  return dots;
}
