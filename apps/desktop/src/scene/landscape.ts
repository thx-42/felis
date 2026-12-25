import { type Frame, fill } from "./frame.ts";
import { clamp, rgb, threshold } from "./palette.ts";

let sky: { key: string; image: HTMLCanvasElement } | undefined;

/** The dithered sky, painted once per size and per theme. */
function skyImage(frame: Frame): HTMLCanvasElement {
  const { width, ground, night } = frame;
  const key = `${width},${ground},${night}`;
  if (sky?.key === key) return sky.image;
  const image = document.createElement("canvas");
  image.width = width;
  image.height = Math.max(1, ground);
  const g = image.getContext("2d");
  if (g === null) throw new Error("This page cannot draw");
  const pixels = g.createImageData(image.width, image.height);
  const bands = frame.palette.sky.map(rgb);
  for (let y = 0; y < image.height; y++) {
    const level = (y / image.height) * 7.2 - 0.1;
    for (let x = 0; x < width; x++) {
      const band = clamp(Math.floor(level + threshold(x, y)), 0, 7);
      pixels.data.set(
        [...(bands[band] ?? [0, 0, 0]), 255],
        (y * width + x) * 4,
      );
    }
  }
  g.putImageData(pixels, 0, 0);
  sky = { key, image };
  return image;
}

const wrap = (value: number, size: number) => ((value % size) + size) % size;

function stars(frame: Frame): void {
  const { width, ground, palette, now, still, camera } = frame;
  for (let j = 0; j < 54; j++) {
    const x = wrap(j * 97.3 + 13 - camera * 0.12, width);
    const y = (j * 61.7) % (ground * 0.72);
    const light = still ? 1 : Math.sin(now / 700 + j * 2.1);
    if (light > -0.5)
      fill(frame, x, y, 1, 1, j % 5 ? palette.faint : palette.star);
    if (j % 11 === 0 && light > 0.55) {
      fill(frame, x - 1, y, 3, 1, palette.star);
      fill(frame, x, y - 1, 1, 3, palette.star);
    }
  }
}

function clouds(frame: Frame): void {
  const { width, ground, palette, now, still, camera } = frame;
  const drift = still ? 0 : now / 900;
  for (let j = 0; j < 6; j++) {
    const x = wrap(j * 71 + drift - camera * 0.2, width + 50) - 34;
    const y = 16 + ((j * 17) % (ground * 0.45));
    fill(frame, x + 4, y, 16, 3, palette.star);
    fill(frame, x, y + 3, 28, 4, palette.star);
    fill(frame, x + 8, y - 3, 8, 3, palette.star);
  }
}

function moon(frame: Frame, at: { x: number; y: number }): void {
  // Far away: it hardly moves, however long the trip.
  const shift = Math.max(-12, Math.min(12, frame.camera * 0.04));
  const left = Math.round(frame.width * at.x - shift);
  for (let y = -10; y <= 10; y++) {
    for (let x = -10; x <= 10; x++) {
      if (x * x + y * y > 92) continue;
      const lit = (x - y) / 28 + 0.45 > threshold(x + 12, y + 12);
      const { moon: face, moonShade } = frame.palette;
      fill(frame, left + x, at.y + y, 1, 1, lit ? face : moonShade);
    }
  }
}

const farHill = (x: number) =>
  18 + 8 * Math.sin(x * 0.021) + 5 * Math.sin(x * 0.05 + 1);
const nearHill = (x: number) =>
  8 + 5 * Math.sin(x * 0.033 + 2) + 3 * Math.sin(x * 0.08);

function hills(frame: Frame, scale: number): void {
  const { width, ground, camera, palette } = frame;
  const layers = [
    { speed: 0.3, height: farHill, color: palette.far },
    { speed: 0.6, height: nearHill, color: palette.near },
  ];
  for (const { speed, height, color } of layers) {
    for (let x = 0; x < width; x++) {
      const top = Math.round(height(x + camera * speed + 400) * scale);
      fill(frame, x, ground - top, 1, top, color);
      const ragged = (x + Math.round(camera * speed)) % 2 === 0;
      if (ragged) fill(frame, x, ground - top - 1, 1, 1, color);
    }
  }
}

function trees(frame: Frame): void {
  const { width, ground, camera, palette } = frame;
  const first = Math.floor((camera * 0.8 - 40) / 61);
  for (let j = first; j <= first + width / 61 + 2; j++) {
    const x = Math.round(j * 61 + 17 - camera * 0.8);
    const height = 16 + ((j * j * 7 + 20) % 13);
    for (let k = 0; k < height; k++) {
      const half = Math.trunc(1 + (k % 6) + k * 0.28);
      const y = ground - height - 3 + k;
      fill(frame, x - half, y, half * 2 + 1, 1, palette.tree);
    }
    fill(frame, x, ground - 4, 1, 4, palette.tree);
  }
}

function soil(frame: Frame): void {
  const { width, height, ground, camera, palette } = frame;
  fill(frame, 0, ground, width, height - ground, palette.ground);
  fill(frame, 0, ground, width, 1, palette.crest);
  for (let y = 1; y < 14; y++) {
    for (let x = 0; x < width; x++) {
      if ((1 - y / 14) * 0.5 > threshold(x + Math.round(camera), y)) {
        fill(frame, x, ground + y, 1, 1, palette.soil);
      }
    }
  }
  const first = Math.floor(camera / 23) - 1;
  for (let j = first; j <= first + width / 23 + 2; j++) {
    const x = Math.round(j * 23 + ((j * j * 13) % 17) - camera);
    fill(frame, x, ground - 2, 1, 2, palette.crest);
    fill(frame, x + 2, ground - 3, 1, 3, palette.crest);
    fill(frame, x + 4, ground - 1, 1, 1, palette.crest);
  }
}

export type Backdrop = {
  /** The moon: a share of the width, and pixels from the top. */
  moon: { x: number; y: number };
  hills: number;
};

/** Everything behind the houses. */
export function landscape(frame: Frame, backdrop: Backdrop): void {
  frame.g.drawImage(skyImage(frame), 0, 0);
  if (frame.night) stars(frame);
  else clouds(frame);
  moon(frame, backdrop.moon);
  hills(frame, backdrop.hills);
  trees(frame);
  soil(frame);
}
