import {
  type AgentAppearance,
  agentAppearanceSchema,
  catPalette,
} from "@felis/shared";
import { drawAccessories } from "./cat-accessories.ts";
import { drawFace, minimalEyes } from "./cat-face.ts";
import { type Box, box, mirrored, type Shape, soft } from "./cat-shapes.ts";

export type CatKind = "agent" | "human";
export type CatDrawing = {
  ear: Shape[];
  head: Shape[];
  eyes: Shape[];
  pupils: Shape[];
  face: Shape[];
  accessories: Shape[];
};

/** Shared paint order. Pupils blink with the eyes but move independently. */
export function catLayers(cat: CatDrawing) {
  return [
    { name: "head", shapes: cat.head },
    { name: "ear", shapes: cat.ear },
    { name: "eyes", shapes: cat.eyes, gaze: cat.pupils },
    { name: "face", shapes: cat.face },
    { name: "accessories", shapes: cat.accessories },
  ] as const;
}

export function catPaths(cat: CatDrawing) {
  return catLayers(cat).flatMap((layer) =>
    layer.name === "eyes" ? [...layer.shapes, ...layer.gaze] : layer.shapes,
  );
}

// Both styles share the same stepped profile, including the ear bases.
const widths = [
  7, 10, 12, 12, 12, 12, 12, 12, 13, 13, 13, 12, 12, 11, 10, 8, 6, 4,
];
const leftEar = Array.from(
  { length: 8 },
  (_, y): Box => [4, y, Math.min(2 + y, 8), 1],
);
const earTip = leftEar.slice(0, 6);
const earBase = leftEar.slice(5);
// Keep one overlapping row under the moving tip when it lifts by one pixel.
const earShades = [
  "#644037",
  "#6a443b",
  "#71493e",
  "#795044",
  "#83594a",
  "#906452",
];
function shadedTip(rows: Box[]) {
  return earShades.flatMap((fill, i) =>
    rows[i] ? [box(fill, [rows[i]])] : [],
  );
}
const siameseTip = shadedTip(leftEar);
const siameseBase = leftEar.slice(5);
const rightEar = mirrored(leftEar).slice(leftEar.length);
const siameseEars = [
  box("#9d6c55", mirrored(siameseBase)),
  ...shadedTip(rightEar),
];
const inner: Box[] = [
  [6, 4, 1, 1],
  [6, 5, 2, 1],
  [6, 6, 3, 1],
];
const head = widths.map((w, j): Box => [16 - w, j + 6, 2 * w, 1]);
const muzzle: Box[] = [...soft(10, 16, 12, 6), [12, 21, 8, 2]];
const markings: Record<AgentAppearance["pattern"], Box[]> = {
  solid: [],
  stripes: [...mirrored([[10, 7, 2, 2]]), [15, 6, 2, 4]],
  spots: [...soft(6, 7, 6, 4), ...soft(22, 8, 4, 3)],
  patch: [
    ...rightEar,
    [18, 6, 5, 1],
    [18, 7, 8, 1],
    [18, 8, 10, 7],
    [20, 15, 8, 2],
    [22, 17, 5, 1],
  ],
};
const tones: Record<AgentAppearance["tone"], [number, number]> = {
  bright: [0.75, 0.145],
  pastel: [0.86, 0.07],
  grey: [0.68, 0.015],
  black: [0.17, 0.005],
  cream: [0.92, 0.045],
  siamese: [0.9, 0.03],
};

const siameseMuzzle = "#5e3a32";

// Build the mask once. Group adjacent pixels of the same colour into one run.
function siameseMask() {
  const ramp = [
    "#fae7c9",
    "#f3d9b7",
    "#eac9a5",
    "#dbb18b",
    "#ca9977",
    "#b58265",
    "#9d6c55",
    "#855644",
    "#704639",
    siameseMuzzle,
  ];
  const bands = ramp.map((): Box[] => []);
  widths.forEach((width, j) => {
    const y = j + 6;
    for (let x = Math.ceil(16 - width); x < 16; x++) {
      const dist = Math.hypot((15.5 - x) / 13.5, (y - 16) / 10);
      const ear = Math.hypot((x - 4) / 8, (y - 5) / 6);
      const index = Math.max(
        0,
        Math.min(9, Math.round(14 - 14 * dist)),
        Math.round(9 - 9 * ear),
      );
      const band = bands[index];
      if (!band || index === 0) continue;
      const last = band.at(-1);
      if (last && last[1] === y && last[0] + last[2] === x)
        band[band.length - 1] = [last[0], y, last[2] + 1, 1];
      else band.push([x, y, 1, 1]);
    }
  });
  return ramp.flatMap((fill, i) => {
    const pixels = bands[i];
    return pixels?.length ? [box(fill, mirrored(pixels))] : [];
  });
}
const mask = siameseMask();

function classicHead(look: AgentAppearance) {
  const { tone, pattern } = look;
  const black = tone === "black";
  const siamese = tone === "siamese";
  const hue = tone === "cream" ? 85 : look.hue;
  const [light, chroma] = tones[tone];
  const coat = black
    ? "#12110f"
    : siamese
      ? "#fae7c9"
      : `oklch(${light} ${chroma} ${hue})`;
  const mark = black
    ? "#2e2b26"
    : `oklch(${light - 0.18} ${Math.max(chroma, 0.04)} ${hue})`;
  const pink = black ? "#c4501a" : "#f48b8b";
  const fur = black
    ? coat
    : `oklch(${Math.min(light + 0.16, 0.97)} ${chroma * 0.55} ${hue})`;
  const patternBoxes = markings[black ? "stripes" : pattern];
  return {
    ...drawFace(look, siamese ? siameseMuzzle : coat),
    ear: [...(siamese ? siameseTip : [box(coat, earTip)]), box(pink, inner)],
    head: [
      ...(siamese ? siameseEars : [box(coat, rightEar)]),
      box(coat, head),
      ...(siamese
        ? mask
        : [
            ...(patternBoxes.length ? [box(mark, patternBoxes)] : []),
            box(fur, muzzle),
            box(coat, earBase),
          ]),
      box(pink, mirrored(inner).slice(inner.length)),
    ],
  };
}

export function drawCat(look: AgentAppearance): CatDrawing {
  if (look.style === "minimal") {
    const dark =
      look.tone === "black" ||
      (look.tone === "bright" && look.hue >= 240 && look.hue <= 305);
    const color =
      look.tone === "black"
        ? "#24212a"
        : `oklch(${dark ? 0.51 : 0.78} .145 ${look.hue})`;
    return {
      ear: [box(color, earTip)],
      head: [box(color, [...rightEar, ...head, ...earBase])],
      eyes: [],
      pupils: minimalEyes(look.mood, dark ? "#fff" : "#000"),
      face: [],
      accessories: [],
    };
  }
  return {
    ...classicHead(look),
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

export const felisAppearance = defaultAppearance("felis", "human");

/** Animation timings, offset per cat so that two never move together. */
export function catPeriods(seed: string) {
  const hash = hashOf(seed);
  return {
    blink: 3000 + (hash % 4001),
    ear: 8000 + ((hash >>> 8) % 5000),
    delay: -(hash % 7000),
  };
}
