/** Rectangles on the 32-pixel drawing grid, rendered in the shared 16-unit viewBox. */
export type Box = readonly [number, number, number, number];
export type Shape = {
  fill: string;
  d: string;
  opacity?: number;
  smooth?: boolean;
};

export function box(fill: string, boxes: readonly Box[]): Shape {
  const d = boxes
    .map(([x, y, w, h]) => `M${x / 2} ${y / 2}h${w / 2}v${h / 2}h${-w / 2}z`)
    .join("");
  return { fill, d };
}

export function mirrored(boxes: readonly Box[]): Box[] {
  return [...boxes, ...boxes.map(([x, y, w, h]): Box => [32 - x - w, y, w, h])];
}

export function soft(x: number, y: number, w: number, h: number): Box[] {
  return [
    [x + 1, y, w - 2, h],
    [x, y + 1, w, h - 2],
  ];
}

export function curve(fill: string, d: string): Shape {
  return { fill, d, smooth: true };
}
