// The cat of the app's own windows, drawn by the web app's own code so that the
// two never differ.
import type { AgentAppearance } from "@felis/shared";
import { catPaths, drawCat as shapesOf } from "../../../web/src/avatar/cat.ts";
import { guideCat } from "../scene/cat.ts";

/** Draws the still cat into a canvas, `unit` pixels per cell: 16 x 12 cells. */
export function drawCat(
  canvas: HTMLCanvasElement,
  unit: number,
  mood: AgentAppearance["mood"] = "neutral",
): void {
  const ratio = devicePixelRatio || 1;
  canvas.width = 16 * unit * ratio;
  canvas.height = 12 * unit * ratio;
  canvas.style.width = `${16 * unit}px`;
  canvas.style.height = `${12 * unit}px`;
  const g = canvas.getContext("2d");
  if (!g) return;
  g.scale(unit * ratio, unit * ratio);
  for (const shape of catPaths(shapesOf({ ...guideCat, mood }))) {
    g.fillStyle = shape.fill;
    g.fill(new Path2D(shape.d));
  }
}
