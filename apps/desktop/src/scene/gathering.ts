import { catSize, catSprite, guideCat } from "./cat.ts";
import { type Frame, fill } from "./frame.ts";
import { clamp, mix } from "./palette.ts";

export type Point = { x: number; y: number };

/** The cat made of dots that come from elsewhere: a star, or a QR code. */
export type Gathering = {
  /** When it starts and how long it takes, in seconds. */
  start: number;
  length: number;
  from: Point[];
  /** Their colour before they take the cat's; none for starlight. */
  color?: string;
  /** Large dots, as the squares of a code. */
  large?: boolean;
  /** Where a star falls first. */
  star?: Point;
};

function fallingStar(frame: Frame, to: Point, progress: number): void {
  const { link, star } = frame.palette;
  const x = mix(frame.width * 0.95, to.x, progress);
  const y = mix(-20, to.y, progress ** 2);
  for (let k = 0; k < 9; k++) {
    const size = k ? 2 : 4;
    const lag = k * 3.4 * (0.4 + progress);
    fill(frame, x + k * 2.2, y - lag, size, size, k % 2 ? link : star);
  }
}

const easeInOut = (t: number) =>
  t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;

/** Draws it at `elapsed` seconds; true once the cat is whole. */
export function drawGathering(
  frame: Frame,
  gathering: Gathering,
  cat: number,
  elapsed: number,
): boolean {
  const { start, length, from, color, large, star } = gathering;
  if (star !== undefined && elapsed < start) {
    fallingStar(frame, star, clamp(elapsed / start));
  }
  const progress = (elapsed - start) / length;
  if (progress < 0) return false;
  if (progress >= 1) return true;
  const left = Math.round(cat - frame.camera - catSize / 2);
  const top = frame.ground - catSize + 2;
  catSprite(guideCat).dots.forEach((dot, index) => {
    const source = from[(index * 7) % from.length];
    if (source === undefined) return;
    const wait = (((index * 37) % 100) / 100) * 0.35;
    const own = clamp((progress - wait) / 0.65);
    const eased = easeInOut(own);
    const swirl = (1 - eased) * eased * 4;
    const x = mix(source.x, left + dot.x, eased) + Math.sin(index) * 18 * swirl;
    const y =
      mix(source.y, top + dot.y, eased) -
      Math.abs(Math.cos(index * 1.7)) * 26 * swirl;
    const size = large && own < 0.5 ? 2 : 1;
    const shown = eased > 0.55 ? dot.color : (color ?? frame.palette.star);
    fill(frame, x, y, size, size, shown);
  });
  return false;
}
