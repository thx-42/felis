import type { AgentAppearance } from "@felis/shared";
import { type Box, box, mirrored, type Shape, soft } from "./cat-shapes.ts";

type Mood = AgentAppearance["mood"];
const iris: Record<AgentAppearance["eyes"], string> = {
  dark: "#524840",
  amber: "#ffb347",
  green: "#67b89e",
  blue: "#86cfff",
  violet: "#ba8bee",
  copper: "#df7440",
};
const smile: Box[] = [
  [15.5, 19, 1, 2],
  ...mirrored([
    [13, 20, 3, 1],
    [12, 19, 1, 1],
  ]),
];
const frown: Box[] = [[14, 20, 4, 1], ...mirrored([[13, 21, 1, 1]])];
const mouths: Record<Mood, Box[]> = {
  neutral: smile,
  happy: smile,
  wink: smile,
  laughing: [
    [13, 19, 6, 2],
    [14, 21, 4, 1],
  ],
  sad: frown,
  grumpy: frown,
  focused: [[15, 19, 2, 1]],
  asleep: [[15, 19, 2, 1]],
  puzzled: [
    [14, 20, 3, 1],
    [17, 19, 2, 1],
  ],
  surprised: soft(14, 19, 4, 4),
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
    box(ink, mouths[mood]),
    box(dark ? "#f99e99" : "#d26669", [[15, 17, 2, 2]]),
  ];
  if (brow) face.push(box(ink, brow));
  if (mood === "laughing") face.push(box("#df5061", [[14, 21, 4, 1]]));
  return { eyes, pupils, face };
}
