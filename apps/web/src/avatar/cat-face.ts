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
const smile: Box[] = mirrored([
  [12, 19, 1, 1],
  [13, 20, 3, 1],
  [15, 19, 1, 1],
]);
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
  focused: [
    [13, 20, 6, 1],
    [19, 19, 1, 1],
  ],
  asleep: [[15, 19, 2, 1]],
  puzzled: [
    [14, 20, 3, 1],
    [17, 19, 2, 1],
  ],
  surprised: soft(14, 19, 4, 4),
};
const brows: Partial<Record<Mood, Box[]>> = {
  sad: mirrored([
    [8, 9, 3, 1],
    [11, 8, 2, 1],
  ]),
  puzzled: [
    [8, 8, 5, 1],
    [19, 10, 5, 1],
  ],
  grumpy: mirrored([
    [8, 10, 3, 1],
    [11, 11, 2, 1],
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
      [x - 3, 15, 1, 1],
      [x - 2, 14, 1, 1],
      [x - 1, 13, 2, 1],
      [x + 1, 14, 1, 1],
      [x + 2, 15, 1, 1],
    ];
  }
  return undefined;
}
function flatTopEye(x: number, y: number, width: number, bottom: number) {
  return [
    [x, y, width, bottom - y],
    [x + 1, bottom, width - 2, 1],
  ] satisfies Box[];
}
export function minimalEyes(mood: Mood, fill: string) {
  return [10, 22].map((x) =>
    box(
      fill,
      closedEye(mood, x) ??
        (mood === "focused"
          ? flatTopEye(x - 2, 11, 4, 17)
          : soft(x - 2, 10, 4, 8)),
    ),
  );
}
function eyeTop(mood: Mood, x: number) {
  switch (mood) {
    case "puzzled":
      return x < 16 ? 10 : 12;
    case "surprised":
      return 9;
    case "sad":
      return 11;
    case "grumpy":
      return 13;
    default:
      return 10;
  }
}
function openEye(x: number, mood: Mood, fill: string) {
  if (mood === "focused") {
    return {
      eye: box(fill, flatTopEye(x - 3, 12, 6, 15)),
      pupils: [
        box("#100e10", [[x - 1, 12, 2, 3]]),
        box("#fffdf2", [[x - 1, 12, 1, 1]]),
      ],
    };
  }
  const y = eyeTop(mood, x);
  const width = mood === "surprised" ? 6 : 5;
  const left = x < 16 ? 8 : 24 - width;
  const top = y + 1;
  const height = 16 - top;
  const shape = soft(left, y, width, 17 - y);
  const pupil: Box[] =
    height <= 2
      ? [[left + 1, top, width - 2, height]]
      : soft(left + 1, top, width - 2, height);
  const glints: Box[] = [[left + 1, top + (height <= 2 ? 0 : 1), 1, 1]];
  if (height >= 4) glints.push([left + width - 2, 14, 1, 1]);
  return {
    eye: box(fill, shape),
    pupils: [box("#100e10", pupil), box("#fffdf2", glints)],
  };
}
export function drawFace(
  { mood, tone, eyes: color }: AgentAppearance,
  coat: string,
) {
  const dark = tone === "black" || tone === "siamese";
  const ink =
    tone === "black"
      ? "#ffe4b9"
      : `color-mix(in srgb, ${coat} ${tone === "siamese" ? 38 : 28}%, black)`;
  const openMouth = mood === "laughing" || mood === "surprised";
  const cavity = `color-mix(in srgb, ${coat} ${dark ? 14 : 6}%, black)`;
  const fill =
    color === "dark" && dark
      ? iris[tone === "black" ? "amber" : "blue"]
      : iris[color];
  const eyes: Shape[] = [];
  const pupils: Shape[] = [];
  for (const x of [10, 22]) {
    const closed = closedEye(mood, x);
    if (closed)
      eyes.push(
        box(tone === "black" && fill === iris.amber ? fill : ink, closed),
      );
    else {
      const open = openEye(x, mood, fill);
      eyes.push(open.eye);
      pupils.push(...open.pupils);
    }
  }
  const brow = brows[mood];
  const face = [
    box(openMouth ? cavity : ink, mouths[mood]),
    box(dark ? "#f99e99" : "#d26669", [[15, 17, 2, 2]]),
  ];
  if (brow) face.push(box(ink, brow));
  if (mood === "laughing")
    face.push(
      box("#df5061", [
        [15, 20, 2, 1],
        [14, 21, 4, 1],
      ]),
    );
  return { eyes, pupils, face };
}
