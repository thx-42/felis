import type { AgentAppearance } from "@felis/shared";
import type { CatColors } from "./cat.ts";
import { type Box, box, mirrored, type Shape } from "./cat-shapes.ts";

type Mood = AgentAppearance["mood"];

const irises: Record<AgentAppearance["eyes"], string | undefined> = {
  dark: undefined,
  amber: "oklch(.8 .16 80)",
  green: "oklch(.78 .19 140)",
  blue: "oklch(.74 .14 240)",
  copper: "oklch(.66 .17 40)",
  violet: "oklch(.7 .18 300)",
};
const logoAmber = "#ffb347";
const glint = "#fff3d6";

// Every mouth hangs from a stem under the nose; the nose and the mouth form one block.
const stem: Box = [7.75, 9.5, 0.5, 0.5];
const mouths: Record<Mood, Box[]> = {
  neutral: [stem, [6.5, 10, 3, 0.5]],
  happy: [
    stem,
    ...mirrored([
      [6, 9.5, 0.5, 0.5],
      [6.5, 10, 1.25, 0.5],
    ]),
  ],
  laughing: [
    [6.5, 9.5, 3, 0.5],
    [7, 10, 2, 1],
  ],
  wink: [
    stem,
    ...mirrored([
      [6, 9.5, 0.5, 0.5],
      [6.5, 10, 1.25, 0.5],
    ]),
  ],
  sad: [stem, [7, 10, 2, 0.5], ...mirrored([[6.5, 10.5, 0.5, 0.5]])],
  puzzled: [stem, [6.5, 10.5, 1.5, 0.5], [8, 10, 1.5, 0.5]],
  focused: [stem, [7.25, 10, 1.5, 0.5]],
  grumpy: [stem, [7, 10, 2, 0.5], ...mirrored([[6.5, 10.5, 0.5, 0.5]])],
  surprised: [[7.5, 10, 1, 1]],
  asleep: [stem, [7.5, 10, 1, 0.5]],
};

/** An open eye: top, height and where the pupil looks (-1 to 1 on each axis). */
type Gaze = { y: number; height: number; look: [number, number] };
const gazes: Partial<Record<Mood, Gaze>> = {
  neutral: { y: 5.5, height: 3, look: [0, 0] },
  wink: { y: 5.5, height: 3, look: [0, 0] },
  sad: { y: 5.5, height: 3, look: [0, 1] },
  puzzled: { y: 5.5, height: 3, look: [1, -1] },
  focused: { y: 6, height: 2.5, look: [0, 1] },
  grumpy: { y: 6.5, height: 2, look: [0, 0] },
  surprised: { y: 5, height: 3.5, look: [0, 0] },
};

const brows: Partial<Record<Mood, Box[]>> = {
  sad: [
    [3.5, 4.5, 0.5, 0.5],
    [4, 4, 1.5, 0.5],
    [12, 4.5, 0.5, 0.5],
    [10.5, 4, 1.5, 0.5],
  ],
  puzzled: [
    [3.5, 3.5, 2.5, 0.5],
    [10, 4, 2.5, 0.5],
  ],
  focused: [
    [3.5, 5, 3, 0.5],
    [9.5, 5, 3, 0.5],
  ],
  grumpy: [
    [3.5, 5, 1, 0.5],
    [4.5, 5.5, 2, 0.5],
    [11.5, 5, 1, 0.5],
    [9.5, 5.5, 2, 0.5],
  ],
};

const eyeWidth = 3;
const pupilSize = 2;
const eyeLeft = 3.5;
const eyeRight = 9.5;

function openEye(
  x: number,
  gaze: Gaze,
  iris: string,
  colors: CatColors,
): { eye: Shape; pupil: Shape[] } {
  const { y, height, look } = gaze;
  const pupilHeight = Math.min(pupilSize, height - 1);
  const px = x + (eyeWidth - pupilSize) / 2 + look[0] * 0.25;
  const py = y + (height - pupilHeight) / 2 + look[1] * 0.25;
  return {
    eye: box(iris, [[x, y, eyeWidth, height]]),
    pupil: [
      box(colors.ink, [[px, py, pupilSize, pupilHeight]]),
      box(glint, [[px, py, 0.5, 0.5]]),
    ],
  };
}

function smilingEye(x: number, fill: string): Shape {
  return box(fill, [
    [x - 0.5, 7, 1, 1],
    [x + 0.5, 6, 1, 1],
    [x + 1.5, 7, 1, 1],
  ]);
}

function closedEye(x: number, fill: string): Shape {
  return box(fill, [
    [x - 0.5, 7, 0.5, 0.5],
    [x, 7.5, 2, 0.5],
    [x + 2, 7, 0.5, 0.5],
  ]);
}

function eyesOf(look: AgentAppearance, colors: CatColors) {
  const lid = look.tone === "black" ? logoAmber : colors.ink;
  // Dark eyes would vanish in the siamese mask: they turn blue there.
  const fallback =
    look.tone === "black"
      ? logoAmber
      : look.tone === "siamese"
        ? irises.blue
        : colors.ink;
  const iris = irises[look.eyes] ?? fallback ?? colors.ink;
  const { mood } = look;
  if (mood === "happy" || mood === "laughing") {
    return { eyes: [smilingEye(4, lid), smilingEye(10, lid)], pupils: [] };
  }
  if (mood === "asleep") {
    return { eyes: [closedEye(4, lid), closedEye(10, lid)], pupils: [] };
  }
  const gaze = gazes[mood] ?? gazes.neutral;
  if (gaze === undefined) return { eyes: [], pupils: [] };
  const left = openEye(eyeLeft, gaze, iris, colors);
  const right =
    mood === "wink" ? undefined : openEye(eyeRight, gaze, iris, colors);
  const brow = brows[mood];
  return {
    eyes: [
      left.eye,
      right?.eye ?? smilingEye(10, lid),
      ...(brow ? [box(lid, brow)] : []),
    ],
    pupils: [...left.pupil, ...(right?.pupil ?? [])],
  };
}

export function drawFace(look: AgentAppearance, colors: CatColors) {
  return {
    ...eyesOf(look, colors),
    rest: [
      box(colors.pink, [[7.5, 8.5, 1, 1]]),
      box(colors.mouth, mouths[look.mood]),
    ],
  };
}
