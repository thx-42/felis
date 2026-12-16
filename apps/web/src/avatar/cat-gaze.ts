export type GazePoint = { x: number; y: number };

type Bounds = Pick<DOMRect, "left" | "top" | "width" | "height">;

/** Map a nearby pointer to bounded SVG user units, returned as CSS pixels. */
export function gazeOffset(
  clientX: number,
  clientY: number,
  bounds: Bounds,
  maxX: number,
  maxY: number,
): GazePoint {
  const dx = clientX - bounds.left - bounds.width / 2;
  const dy = clientY - bounds.top - bounds.height * 0.535;
  const distance = Math.hypot(dx, dy);
  const radius = bounds.width * 1.48;
  if (distance === 0 || distance >= radius || bounds.width === 0) {
    return { x: 0, y: 0 };
  }
  const proximity = Math.min(
    1,
    distance / (bounds.width * 0.18),
    (radius - distance) / (bounds.width * 0.42),
  );
  return {
    x: (dx / distance) * maxX * proximity,
    y: (dy / distance) * maxY * proximity,
  };
}
