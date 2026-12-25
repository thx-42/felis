import type { Frame } from "./frame.ts";
import type { Point } from "./gathering.ts";
import { rgb, threshold } from "./palette.ts";

/**
 * The dithered circle that uncovers the landscape at the start, or that opens
 * it on what is behind at the end. `radius` is in the landscape's pixels.
 */
function circle(
  frame: Frame,
  around: Point,
  radius: number,
  outside: boolean,
  color: [number, number, number, number],
): void {
  const { g, width, height } = frame;
  const image = g.getImageData(0, 0, width, height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const far = Math.hypot(x - around.x, y - around.y);
      const beyond = far + threshold(x, y) * 46 > radius;
      if (beyond === outside) image.data.set(color, (y * width + x) * 4);
    }
  }
  g.putImageData(image, 0, 0);
}

/** `progress` from 0, all covered, to 1, all shown. */
export function reveal(frame: Frame, around: Point, progress: number): void {
  const reach = frame.width + frame.ground;
  const radius = progress <= 0 ? -1 : progress ** 2 * reach;
  circle(frame, around, radius, true, [...rgb(frame.palette.ground), 255]);
}

/** `progress` from 0, the whole landscape, to 1, what is behind it. */
export function open(frame: Frame, around: Point, progress: number): void {
  const reach = frame.width + frame.height;
  circle(frame, around, progress ** 2 * reach, false, [0, 0, 0, 0]);
}
