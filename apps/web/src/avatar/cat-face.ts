import type { AgentAppearance } from "@felis/shared";
import {
  type Box,
  box,
  curve,
  mirrored,
  type Shape,
  soft,
} from "./cat-shapes.ts";

type Mood = AgentAppearance["mood"];
const iris: Record<AgentAppearance["eyes"], string> = {
  dark: "#524840",
  amber: "#ffb347",
  green: "#67b89e",
  blue: "#86cfff",
  violet: "#ba8bee",
  copper: "#df7440",
};
const smile =
  "M6.1 9.78Q5.99 9.44 6.39 9.47Q7.15 10.51 7.76 9.48V9.2H8.24V9.48Q8.85 10.51 9.61 9.47Q10.01 9.44 9.9 9.78Q9.13 11.04 8 9.99Q6.87 11.04 6.1 9.78Z";
const frown =
  "M6.5 10.66Q8 9.15 9.5 10.66Q9.6 11.06 9.16 10.99Q8 9.92 6.84 10.99Q6.4 11.06 6.5 10.66Z";
const resting =
  "M7.6 9.5H8.4A.26 .26 0 0 1 8.4 10.02H7.6A.26 .26 0 0 1 7.6 9.5Z";
const mouths: Record<Mood, string> = {
  neutral: smile,
  happy: smile,
  wink: smile,
  laughing:
    "M6.5 9.75Q6.45 9.5 6.75 9.5H9.25Q9.55 9.5 9.5 9.75C9.23 11.73 6.77 11.73 6.5 9.75Z",
  sad: frown,
  grumpy: frown,
  focused: resting,
  asleep: resting,
  puzzled:
    "M7 10Q8.15 10.08 9.03 9.5Q9.5 9.4 9.36 9.91Q8.4 10.58 7 10.5Q6.62 10.25 7 10Z",
  surprised: "M7.1 10.55A.9 1.05 0 1 1 8.9 10.55A.9 1.05 0 1 1 7.1 10.55Z",
};
const brows: Partial<Record<Mood, Box[]>> = {
  sad: mirrored([
    [8, 9, 2.5, 1],
    [10.5, 8, 2.5, 1],
  ]),
  puzzled: [
    [8, 8, 5, 1],
    [19, 10, 5, 1],
  ],
  focused: mirrored([[7.5, 10, 6, 1]]),
  grumpy: mirrored([
    [8, 10, 2.5, 1],
    [10.5, 11, 2.5, 1],
  ]),
};
function closedEye(mood: Mood, x: number): Box[] | undefined {
  if (mood === "asleep")
    return [
      [x - 2, 15, 4, 1],
      [x - 3, 14, 1, 1],
      [x + 2, 14, 1, 1],
    ];
  if (mood === "happy" || mood === "laughing" || (mood === "wink" && x > 16)) {
    return [
      [x - 3, 14, 2, 2],
      [x - 1, 13, 2, 2],
      [x + 1, 14, 2, 2],
    ];
  }
  return undefined;
}
export function minimalEyes(mood: Mood, fill: string) {
  return [10.5, 21.5].map((x) =>
    box(fill, closedEye(mood, x) ?? soft(x - 2, 10, 4, 8)),
  );
}
function eyeTop(mood: Mood, x: number) {
  switch (mood) {
    case "puzzled":
      return x < 16 ? 10 : 12;
    case "focused":
      return 12;
    case "surprised":
      return 9.5;
    case "sad":
      return 11;
    case "grumpy":
      return 13;
    default:
      return 10.5;
  }
}
function openEye(x: number, mood: Mood, fill: string) {
  const y = eyeTop(mood, x);
  const width = mood === "surprised" ? 6 : 5;
  const left = x - width / 2;
  const top = y + (mood === "sad" ? 1.25 : 0.875);
  const height = 16.375 - top;
  const glints: Box[] = [[left + 1, top + 0.375, 1.25, 1.25]];
  if (height > 3.5) glints.push([left + width - 2.25, 15, 0.75, 0.75]);
  return {
    eye: box(fill, soft(left, y, width, 17 - y)),
    pupils: [
      box("#100e10", soft(left + 0.75, top, width - 1.5, height)),
      box("#fffdf2", glints),
    ],
  };
}
export function drawFace({ mood, tone, eyes: color }: AgentAppearance) {
  const dark = tone === "black" || tone === "siamese";
  const ink = dark ? "#ffe4b9" : "#44252a";
  const fill =
    color === "dark" && dark
      ? iris[tone === "black" ? "amber" : "blue"]
      : iris[color];
  const eyes: Shape[] = [];
  const pupils: Shape[] = [];
  for (const x of [10.5, 21.5]) {
    const closed = closedEye(mood, x);
    if (closed) eyes.push(box(ink, closed));
    else {
      const open = openEye(x, mood, fill);
      eyes.push(open.eye);
      pupils.push(...open.pupils);
    }
  }
  const brow = brows[mood];
  const face = [
    curve(ink, mouths[mood]),
    box(dark ? "#f99e99" : "#d26669", [[15, 17, 2, 2]]),
  ];
  if (brow) face.push(box(ink, brow));
  if (mood === "laughing")
    face.push(
      curve("#df5061", "M7.13 10.79Q8 10.22 8.87 10.79Q8 11.58 7.13 10.79Z"),
    );
  return { eyes, pupils, face };
}
