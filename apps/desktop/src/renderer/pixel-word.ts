// "Felis" in blocks, the same in the launch animation and on the sign-in screen.
import { bayer } from "./pixel-art.ts";

const text = "Felis";
const block = 2;
export const wordBox = { width: 420, height: 90 };

type WordPoint = { x: number; y: number; letter: number; t: number };

/** The blocks of the word, centred in `wordBox`; read again once fonts load. */
export function wordPoints(): WordPoint[] {
  const { width, height } = wordBox;
  const off = document.createElement("canvas");
  off.width = width;
  off.height = height;
  const g = off.getContext("2d");
  if (!g) return [];
  g.font = "600 64px Geist, Inter, system-ui, sans-serif";
  g.textBaseline = "middle";
  const x0 = (width - g.measureText(text).width) / 2;
  g.fillText(text, x0, 46);
  const edges = [...Array(text.length + 1).keys()].map(
    (i) => x0 + g.measureText(text.slice(0, i)).width,
  );
  const data = g.getImageData(0, 0, width, height).data;
  const points: WordPoint[] = [];
  for (let y = 0; y < height; y += block) {
    for (let x = 0; x < width; x += block) {
      if ((data[((y + 1) * width + x + 1) * 4 + 3] ?? 0) <= 110) continue;
      let letter = 0;
      while (letter < text.length - 1 && x > (edges[letter + 1] ?? 0)) letter++;
      const t = bayer[((y / block) % 4) * 4 + ((x / block) % 4)] ?? 0;
      points.push({ x, y, letter, t });
    }
  }
  return points;
}

/** Paints the word; each letter dithers in as its `progress` reaches 1. */
export function paintWord(
  g: CanvasRenderingContext2D,
  points: WordPoint[],
  x0: number,
  y0: number,
  progress: (letter: number) => number = () => 1,
): void {
  g.fillStyle = "#ededef";
  for (const p of points) {
    const q = progress(p.letter);
    if (q > p.t) {
      g.fillRect(x0 + p.x, y0 + p.y - (1 - q) * 8, block, block);
    }
  }
}

/** Draws the still word into a canvas cut to its letters. */
export function drawWord(canvas: HTMLCanvasElement): void {
  const points = wordPoints();
  if (points.length === 0) return;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const width = Math.max(...xs) + block - left;
  const height = Math.max(...ys) + block - top;
  const ratio = devicePixelRatio || 1;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  const g = canvas.getContext("2d");
  if (!g) return;
  g.scale(ratio, ratio);
  paintWord(g, points, -left, -top);
}
