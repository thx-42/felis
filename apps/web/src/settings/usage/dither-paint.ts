/** Ordered dither, Bayer 4×4: the threshold of each cell, between 0 and 1. */
const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(
  (value) => (value + 0.5) / 16,
);

/** The frame of a chart, in CSS pixels. */
export type Plot = {
  width: number;
  height: number;
  left: number;
  bottom: number;
  /** x of the i-th point, y of a value. */
  x: (index: number) => number;
  y: (value: number) => number;
};

const pixel = 2;
const fadeLength = 90;

/** The value of a stack between two points, read at x. */
function at(stack: number[], plot: Plot, x: number): number {
  const last = stack.length - 1;
  const step = last > 0 ? (plot.x(last) - plot.x(0)) / last : 1;
  const f = (x - plot.x(0)) / step;
  const i = Math.max(0, Math.min(last - 1, Math.floor(f)));
  const t = Math.min(1, Math.max(0, f - i));
  return (stack[i] ?? 0) * (1 - t) + (stack[i + 1] ?? stack[i] ?? 0) * t;
}

/**
 * Fills each band of a stacked chart with ordered dither: dense under its top
 * line, dissolving towards the band below (D-287). `stacks` are cumulative,
 * bottom first; `colors` are resolved CSS colours.
 */
export function paintDither(
  context: CanvasRenderingContext2D,
  plot: Plot,
  stacks: number[][],
  colors: string[],
): void {
  context.clearRect(0, 0, plot.width, plot.height);
  const base = plot.height - plot.bottom;
  const end = plot.x(Math.max(0, (stacks[0]?.length ?? 1) - 1));
  for (let x = plot.left; x < end; x += pixel) {
    const column = Math.floor(x / pixel);
    stacks.forEach((stack, band) => {
      const top = plot.y(at(stack, plot, x));
      const below = stacks[band - 1];
      const bottom = below ? plot.y(at(below, plot, x)) : base;
      context.fillStyle = colors[band] ?? "#888";
      for (let y = Math.ceil(top / pixel) * pixel; y < bottom; y += pixel) {
        const density = Math.max(0.05, 0.95 * (1 - (y - top) / fadeLength));
        const row = Math.floor(y / pixel);
        if ((bayer[(row % 4) * 4 + (column % 4)] ?? 1) < density) {
          context.fillRect(x, y, pixel, pixel);
        }
      }
    });
  }
}
