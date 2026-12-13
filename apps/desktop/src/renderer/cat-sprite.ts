import { bayer, catLook, paintCat } from "./pixel-art.ts";

/** Source pixels per cell: twice the size shown, for Retina screens. */
const cellSize = 28;

function sheet(asleep: boolean): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 16 * cellSize;
  canvas.height = 12 * cellSize;
  const g = canvas.getContext("2d");
  if (g) {
    paintCat(g, cellSize, asleep ? { ...catLook, mood: "asleep" } : catLook);
  }
  return canvas;
}

/** The cells the cat covers, so the animation can bring them in one by one. */
function coveredCells(canvas: HTMLCanvasElement) {
  const data = canvas
    .getContext("2d")
    ?.getImageData(0, 0, canvas.width, canvas.height).data;
  const cells: { x: number; y: number }[] = [];
  for (let y = 0; y < 12; y++) {
    for (let x = 0; x < 16; x++) {
      const middle =
        (y * cellSize + cellSize / 2) * canvas.width +
        x * cellSize +
        cellSize / 2;
      if ((data?.[middle * 4 + 3] ?? 0) > 0) cells.push({ x, y });
    }
  }
  return cells;
}

export function catSprite() {
  const open = sheet(false);
  const closed = sheet(true);
  return {
    cells: coveredCells(open),
    /** Draws one cell, whole or dithered while it appears (`shown` under 1). */
    cell(
      g: CanvasRenderingContext2D,
      at: { x: number; y: number },
      to: { x: number; y: number; size: number },
      shown: number,
      blink: boolean,
    ): void {
      const image = blink ? closed : open;
      const parts = shown >= 1 ? 1 : 3;
      const from = cellSize / parts;
      const size = to.size / parts;
      for (let i = 0; i < parts; i++) {
        for (let j = 0; j < parts; j++) {
          const threshold = bayer[(j % 4) * 4 + ((i + at.x) % 4)] ?? 1;
          if (parts > 1 && shown <= threshold) continue;
          g.drawImage(
            image,
            at.x * cellSize + i * from,
            at.y * cellSize + j * from,
            from,
            from,
            to.x + i * size,
            to.y + j * size,
            // Overlaps hide the seams, less as the cat gets small.
            size + Math.min(0.5, size / 20),
            size + Math.min(0.5, size / 20),
          );
        }
      }
    },
  };
}
