import {
  type AgentAppearance,
  agentAppearanceSchema,
  catPalette,
} from "@felis/shared";
import { drawAccessories } from "./cat-accessories.ts";
import { drawFace } from "./cat-face.ts";
import { type Box, box, mirrored, type Shape } from "./cat-shapes.ts";

export type CatKind = "agent" | "human";

// A slim head with tall pointed ears, cheek tufts and a tapering chin.
const leftEar: Box[] = [
  [2, 0, 1, 1],
  [2, 1, 2, 1],
  [2, 2, 3, 1],
  // The base overlaps the head: the twitch must not open a gap there.
  [2, 3, 3, 1],
];
// The left inner ear moves with its ear; the others stay on the head.
const leftInner: Box[] = [
  [3, 2, 1, 1],
  [3, 3, 2, 1],
];
const head: Box[] = [
  [13, 0, 1, 1],
  [12, 1, 2, 1],
  [11, 2, 3, 1],
  [2, 3, 12, 5],
  [1, 8, 14, 1],
  [2, 9, 12, 1],
  [4, 10, 8, 1],
];
// The bases sit on the head, so they are painted after it.
const innerEars: Box[] = [
  [12, 2, 1, 1],
  [11, 3, 2, 1],
];
// The black cat of the logo: three tabby marks, no cheek stripes.
const logoMarks: Box[] = [
  [5, 4, 1, 1],
  [7.5, 3, 1, 2],
  [10, 4, 1, 1],
];
const muzzle: Box[] = [[5, 8, 6, 4]];
// The right ear is part of the head shape, so the siamese points repaint it.
const rightEar: Box[] = [
  [13, 0, 1, 1],
  [12, 1, 2, 1],
  [11, 2, 3, 1],
  [11, 3, 3, 1],
];
// Where the head starts on each row from the cheeks down to the chin.
const headEdges: Record<number, number> = { 8: 1, 10: 4, 11: 5 };

/** A round patch centred on the nose, in half-pixel rows kept inside the head. */
function roundPatch(radiusX: number, radiusY: number): Box[] {
  const centerY = 8.5;
  const rows = Array.from({ length: 18 }, (_, row) => 3 + row / 2);
  return rows.flatMap((y): Box[] => {
    const reach = 1 - ((y + 0.25 - centerY) / radiusY) ** 2;
    if (reach <= 0) return [];
    const half = Math.round(radiusX * Math.sqrt(reach) * 2) / 2;
    const left = Math.max(8 - half, headEdges[Math.floor(y)] ?? 2);
    return left < 8 ? [[left, y, 16 - 2 * left, 0.5]] : [];
  });
}

const siameseMask = roundPatch(4.75, 4);
// Lighter and wider steps around the mask and under the ears: dark fades into pale.
const fadeSteps: Box[][] = [
  [
    ...roundPatch(6, 5.25),
    ...mirrored([
      [2, 4, 2.5, 0.5],
      [2, 4.5, 1.5, 0.5],
    ]),
  ],
  [...roundPatch(5.6, 4.85), ...mirrored([[2, 4, 1.5, 0.5]])],
  roundPatch(5.2, 4.45),
];
const markings: Record<AgentAppearance["pattern"], Box[]> = {
  solid: [],
  stripes: [
    [5, 4, 1, 1],
    [7.5, 4, 1, 2],
    [10, 4, 1, 1],
    ...mirrored([[2, 9, 1, 1]]),
  ],
  spots: [
    [9, 4, 3, 1],
    [10, 5, 1, 1],
    [2, 8, 2, 2],
    [12, 9, 1, 1],
  ],
  patch: [
    [13, 0, 1, 1],
    [12, 1, 2, 1],
    [11, 2, 3, 1],
    [9, 3, 5, 5],
    [11, 8, 4, 1],
    [11, 9, 3, 1],
  ],
};

/** Lightness and chroma of each coat tone; the hue comes from the cat. */
const tones: Record<AgentAppearance["tone"], [number, number]> = {
  bright: [0.72, 0.14],
  pastel: [0.86, 0.07],
  grey: [0.68, 0.015],
  black: [0.17, 0.005],
  cream: [0.92, 0.045],
  siamese: [0.9, 0.03],
};

const creamHue = 85;
// Siamese points: ears and mask are dark brown on a pale warm body.
const siamesePoint = "#4a372d";

function coatColors(look: AgentAppearance) {
  const warm = look.tone === "cream" || look.tone === "siamese";
  const hue = warm ? creamHue : look.hue;
  const [light, chroma] = tones[look.tone];
  const black = look.tone === "black";
  const siamese = look.tone === "siamese";
  return {
    coat: black ? "#12110f" : `oklch(${light} ${chroma} ${hue})`,
    point: siamese ? siamesePoint : undefined,
    fades: siamese
      ? [14, 34, 62].map(
          (share) =>
            `color-mix(in oklab, ${siamesePoint} ${share}%, oklch(${light} ${chroma} ${hue}))`,
        )
      : [],
    // On the black coat the muzzle only extends the face, same colour.
    muzzle: black
      ? "#12110f"
      : `oklch(${Math.min(light + 0.14, 0.97)} ${chroma * 0.6} ${hue})`,
    mark: black
      ? "#2e2b26"
      : `oklch(${light - 0.18} ${Math.max(chroma, 0.04)} ${hue})`,
    // The mouth of a black cat must stay visible on its coat.
    mouth: black || siamese ? "#cbbfae" : `oklch(.24 .04 ${hue})`,
    ink: black ? "#0e0c0b" : `oklch(.24 .04 ${hue})`,
    pink: black ? "#c4501a" : "oklch(.74 .12 15)",
    // A black cat has dark orange inner ears, like the logo.
    inner: siamese ? siamesePoint : black ? "#c4501a" : "oklch(.74 .12 15)",
  };
}

function siamesePoints(colors: CatColors): Shape[] {
  const { point, fades } = colors;
  if (point === undefined) return [];
  return [
    ...fadeSteps.map((boxes, step) => box(fades[step] ?? point, boxes)),
    box(point, [...rightEar, ...siameseMask]),
  ];
}

export type CatColors = ReturnType<typeof coatColors>;

export type CatDrawing = {
  ear: Shape[];
  head: Shape[];
  eyes: Shape[];
  /** Pupils and glints: they move inside the eyes. */
  pupils: Shape[];
  face: Shape[];
  accessories: Shape[];
};

export function drawCat(look: AgentAppearance): CatDrawing {
  const colors = coatColors(look);
  const face = drawFace(look, colors);
  const black = look.tone === "black";
  const pattern = black
    ? logoMarks
    : look.tone === "siamese"
      ? []
      : markings[look.pattern];
  return {
    ear: [
      box(colors.point ?? colors.coat, leftEar),
      box(colors.inner, leftInner),
    ],
    head: [
      box(colors.coat, head),
      ...(pattern.length > 0 ? [box(colors.mark, pattern)] : []),
      ...siamesePoints(colors),
      box(colors.inner, innerEars),
      // The round siamese mask already covers the muzzle.
      ...(colors.point ? [] : [box(colors.muzzle, muzzle)]),
    ],
    eyes: face.eyes,
    pupils: face.pupils,
    face: face.rest,
    accessories: drawAccessories(look),
  };
}

const FNV_OFFSET = 2166136261;
const FNV_PRIME = 16777619;
const humanHue = 195;

function hashOf(seed: string): number {
  return [...seed].reduce(
    (value, char) =>
      Math.imul(value ^ (char.codePointAt(0) ?? 0), FNV_PRIME) >>> 0,
    FNV_OFFSET,
  );
}

/** The cat of a member who never chose one: stable for a given handle. */
export function defaultAppearance(
  seed: string,
  kind: CatKind,
): AgentAppearance {
  const hash = hashOf(seed);
  const patterns = ["solid", "stripes", "spots"] as const;
  return agentAppearanceSchema.parse({
    ...(kind === "human" ? { tone: "black", mood: "happy" } : {}),
    hue:
      kind === "human"
        ? humanHue
        : (catPalette[(Math.imul(hash, 175) >>> 0) % catPalette.length]?.hue ??
          humanHue),
    pattern:
      kind === "human"
        ? "stripes"
        : (patterns[(hash >>> 16) % patterns.length] ?? "solid"),
  });
}

/** Animation timings, offset per cat so that two never move together. */
export function catPeriods(seed: string) {
  const hash = hashOf(seed);
  return {
    blink: 3000 + (hash % 4001),
    ear: 8000 + ((hash >>> 8) % 5000),
    look: 650 + (hash % 350),
    delay: -(hash % 7000),
  };
}
