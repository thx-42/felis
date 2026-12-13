// The cat of the logo, drawn by the web app's own code so that the two never
// differ (D-206).
import type { AgentAppearance } from "@felis/shared";
import {
  defaultAppearance,
  drawCat as shapesOf,
} from "../../../web/src/avatar/cat.ts";

/** felis's cat, 16 x 12 units. */
export const catLook: AgentAppearance = defaultAppearance("felis", "human");

/** Paints the cat with its top left corner at the origin, `unit` pixels per cell. */
export function paintCat(
  g: CanvasRenderingContext2D,
  unit: number,
  look: AgentAppearance = catLook,
): void {
  const cat = shapesOf(look);
  const layers = [cat.head, cat.ear, cat.eyes, cat.pupils, cat.face];
  g.save();
  g.scale(unit, unit);
  for (const shape of layers.flat()) {
    g.globalAlpha = shape.opacity ?? 1;
    g.fillStyle = shape.fill;
    g.fill(new Path2D(shape.d));
  }
  g.restore();
}

/** The pixels of one cell of the cat that stays in the title bar. */
export const dockUnit = 1.5;

/** 4 x 4 ordered-dither thresholds, between 0 and 1. */
export const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(
  (v) => (v + 0.5) / 16,
);

export function roundRect(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r = h / 2,
): void {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
}

/** Draws the still cat into a canvas, `unit` pixels per cell. */
export function drawCat(canvas: HTMLCanvasElement, unit: number): void {
  const ratio = devicePixelRatio || 1;
  canvas.width = 16 * unit * ratio;
  canvas.height = 12 * unit * ratio;
  canvas.style.width = `${16 * unit}px`;
  canvas.style.height = `${12 * unit}px`;
  const g = canvas.getContext("2d");
  if (!g) return;
  g.scale(ratio, ratio);
  paintCat(g, unit);
}
