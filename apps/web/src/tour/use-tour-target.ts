import { useEffect, useMemo, useState } from "react";

export type TourRect = {
  top: number;
  left: number;
  width: number;
  height: number;
};

function centeredRect(): DOMRect {
  return new DOMRect(window.innerWidth / 2, window.innerHeight / 2, 0, 0);
}

/** The first visible element carrying the anchor. */
function findTarget(anchor: string): HTMLElement | null {
  const all = document.querySelectorAll<HTMLElement>(`[data-tour="${anchor}"]`);
  for (const element of all) {
    const rect = element.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) return element;
  }
  return null;
}

function sameRect(a: TourRect | null, b: TourRect | null): boolean {
  if (a === null || b === null) return a === b;
  return (
    a.top === b.top &&
    a.left === b.left &&
    a.width === b.width &&
    a.height === b.height
  );
}

/**
 * A tour's anchor, looked up again on every frame: pages change, slide in and
 * scroll under the tour, and the halo must follow without a stale place.
 */
export function useTourTarget(anchor: string | null) {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [rect, setRect] = useState<TourRect | null>(null);
  useEffect(() => {
    let frame = 0;
    const follow = () => {
      const found = anchor === null ? null : findTarget(anchor);
      setElement((current) => (current === found ? current : found));
      const box = found?.getBoundingClientRect();
      const next =
        box === undefined
          ? null
          : {
              top: box.top,
              left: box.left,
              width: box.width,
              height: box.height,
            };
      setRect((current) => (sameRect(current, next) ? current : next));
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [anchor]);
  const virtualRef = useMemo(
    () => ({
      current: {
        getBoundingClientRect: (): DOMRect =>
          element?.getBoundingClientRect() ?? centeredRect(),
      },
    }),
    [element],
  );
  return { element, rect, virtualRef };
}
