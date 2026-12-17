export type GazePoint = { x: number; y: number };

type Bounds = Pick<DOMRect, "left" | "top" | "width" | "height">;

/** Map a pointer anywhere on the page to bounded SVG user units, returned as CSS pixels. */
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
  if (distance === 0 || bounds.width === 0) return { x: 0, y: 0 };
  const proximity = Math.min(1, distance / (bounds.width * 0.18));
  return {
    x: (dx / distance) * maxX * proximity,
    y: (dy / distance) * maxY * proximity,
  };
}
