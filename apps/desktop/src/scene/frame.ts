import type { Palette } from "./palette.ts";

/** One image of the landscape being painted, in its own large pixels. */
export type Frame = {
  g: CanvasRenderingContext2D;
  /** Screen pixels for one of the landscape's, where the cats are drawn. */
  scale: number;
  width: number;
  height: number;
  palette: Palette;
  night: boolean;
  /** Milliseconds, for what moves by itself. */
  now: number;
  /** The person asked for less motion: nothing moves by itself. */
  still: boolean;
  /** The left edge of what is seen, and the line everything stands on. */
  camera: number;
  ground: number;
};

export function fill(
  frame: Frame,
  x: number,
  y: number,
  width: number,
  height: number,
  color: string,
): void {
  frame.g.fillStyle = color;
  frame.g.fillRect(
    Math.round(x),
    Math.round(y),
    Math.round(width),
    Math.round(height),
  );
}
