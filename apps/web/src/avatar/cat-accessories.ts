import type { AgentAppearance } from "@felis/shared";
import { type Box, box, mirrored, type Shape, soft } from "./cat-shapes.ts";

const gold = "#ffb640";
const white = "#fff7da";
const navy = "#323556";
type Colors = { main: string; shade: string };
type Drawer = (colors: Colors) => Shape[];

const headwear: Record<AgentAppearance["head"], Drawer> = {
  none: () => [],
  hat: ({ main, shade }) => [
    box(main, [...soft(9, 0, 14, 7), [6, 6, 20, 2]]),
    box(shade, [[9, 4, 14, 2]]),
  ],
  top_hat: ({ main }) => [
    box(navy, [
      [11, -3, 10, 10],
      [8, 6, 16, 2],
    ]),
    box(main, [[11, 3, 10, 3]]),
    box("#626483", [[12, -2, 1, 5]]),
  ],
  crown: ({ main }) => [
    box(gold, [
      ...mirrored([
        [10, 1, 2, 6],
        [12, 3, 2, 4],
      ]),
      [14, 2, 4, 5],
      [15, 0, 2, 3],
    ]),
    box(main, [[15, 4, 2, 2]]),
    box("#cb7629", [[10, 7, 12, 1]]),
  ],
  headband: ({ main }) => [
    box(main, [
      [4, 7, 24, 2],
      [27, 6, 3, 4],
      [29, 5, 3, 2],
      [29, 10, 3, 2],
    ]),
  ],
  flower: ({ main }) => [
    box(main, [...soft(21, 1, 6, 6), [23, 0, 2, 8], [20, 3, 8, 2]]),
    box(gold, [[23, 3, 2, 2]]),
  ],
  beanie: ({ main, shade }) => [
    box(main, [...soft(8, 0, 16, 7), [11, -1, 10, 2]]),
    box(shade, soft(7, 5, 18, 4)),
    box(white, [...soft(14, -3, 4, 4), [14, 6, 4, 2]]),
  ],
  beret: ({ main, shade }) => [
    box(main, [...soft(7, 1, 17, 6), [10, 0, 11, 2]]),
    box(shade, [
      [8, 6, 15, 2],
      [14, -2, 2, 3],
    ]),
  ],
  halo: () => [
    box(gold, soft(6, -2, 20, 5)),
    box(white, [[8, -1, 16, 3]]),
    box(navy, [[10, 0, 12, 1]]),
  ],
  cap: ({ main, shade }) => [
    box(main, soft(8, 0, 16, 8)),
    box(shade, [
      [7, 6, 20, 2],
      [21, 8, 7, 1],
    ]),
    box(white, [
      [15, 2, 2, 3],
      [14, 3, 4, 1],
    ]),
  ],
};
function ring(x: number): Box[] {
  return [
    [x - 3, 9, 6, 1],
    [x - 3, 18, 6, 1],
    [x - 5, 11, 1, 6],
    [x + 4, 11, 1, 6],
    [x - 4, 10, 1, 1],
    [x + 3, 10, 1, 1],
    [x - 4, 17, 1, 1],
    [x + 3, 17, 1, 1],
  ];
}
const eyewear: Record<AgentAppearance["face"], Drawer> = {
  none: () => [],
  glasses: ({ main }) => [
    box(main, [
      ...ring(10),
      ...ring(22),
      [14, 13, 4, 1],
      ...mirrored([[3, 12, 2, 1]]),
    ]),
  ],
  sunglasses: ({ shade }) => [
    box(shade, [
      [3, 10, 26, 2],
      ...mirrored([
        [5, 12, 10, 5],
        [6, 17, 8, 1],
      ]),
    ]),
    box(
      "#93b7ff",
      mirrored([
        [7, 12, 3, 1],
        [6, 13, 2, 1],
      ]),
    ),
  ],
  monocle: () => [box(gold, [...ring(22), [26, 17, 1, 7], [25, 23, 1, 2]])],
  hearts: ({ main, shade }) => [
    box(main, [
      ...mirrored([
        ...soft(5, 10, 10, 5),
        [6, 15, 8, 1],
        [7, 16, 6, 1],
        [8, 17, 4, 1],
        [9, 18, 2, 1],
      ]),
      [15, 12, 2, 1],
    ]),
    box(shade, mirrored([[9, 10, 2, 1]])),
    box(white, mirrored([[7, 11, 2, 1]])),
  ],
  headset: ({ main, shade }) => [
    box(shade, [...mirrored([[3, 10, 3, 8]]), [26, 17, 1, 4], [22, 20, 5, 1]]),
    box(main, [
      ...mirrored([
        [1, 11, 3, 6],
        [4, 7, 2, 4],
      ]),
      [5, 6, 22, 2],
      ...soft(20, 19, 4, 3),
    ]),
  ],
  eyepatch: ({ shade }) => [
    box(shade, [
      ...soft(4, 10, 12, 8),
      [14, 11, 2, 1],
      [16, 10, 2, 1],
      [18, 9, 2, 1],
      [20, 8, 2, 1],
      [22, 7, 2, 1],
      [24, 6, 2, 1],
    ]),
    box(white, [[6, 11, 2, 2]]),
  ],
};
const neckwear: Record<AgentAppearance["neck"], Drawer> = {
  none: () => [],
  bowtie: ({ main, shade }) => [
    box(
      main,
      mirrored([
        [9, 23, 3, 5],
        [12, 24, 3, 3],
      ]),
    ),
    box(shade, [[15, 24, 2, 3]]),
  ],
  collar: ({ main }) => [
    box(main, [[10, 23, 12, 1]]),
    box(gold, soft(14, 23, 4, 4)),
  ],
  scarf: ({ main }) => [
    box(main, [...soft(7, 22, 18, 4), [19, 24, 4, 5]]),
    box(white, [[19, 26, 4, 1], ...mirrored([[10, 22, 2, 4]])]),
  ],
  bandana: ({ main }) => [
    box(main, [
      [8, 22, 16, 2],
      [10, 24, 12, 1],
      [11, 25, 10, 1],
      [12, 26, 8, 1],
      [13, 27, 6, 1],
      [14, 28, 4, 1],
    ]),
    box(white, [[15, 24, 2, 2]]),
  ],
  tie: ({ main, shade }) => [
    box(shade, [[10, 22, 12, 1]]),
    box(main, [...soft(14, 22, 4, 3), [15, 25, 2, 4], [14, 26, 4, 2]]),
  ],
};
const colorsOf = (hue: number): Colors => ({
  main: `oklch(.62 .18 ${hue})`,
  shade: `oklch(.42 .13 ${hue})`,
});

export function drawAccessories(look: AgentAppearance) {
  const { accent, headHue, faceHue, neckHue } = look;
  return [
    ...neckwear[look.neck](colorsOf(neckHue ?? accent)),
    ...eyewear[look.face](colorsOf(faceHue ?? accent)),
    ...headwear[look.head](colorsOf(headHue ?? accent)),
  ];
}
