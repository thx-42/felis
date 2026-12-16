import { useRouterState } from "@tanstack/react-router";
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

/** The first visible element carrying the anchor, else the first one there is. */
function findTarget(anchor: string): HTMLElement | null {
  const all = document.querySelectorAll<HTMLElement>(`[data-tour="${anchor}"]`);
  let first: HTMLElement | null = null;
  for (const element of all) {
    first ??= element;
    const rect = element.getBoundingClientRect();
    if (rect.width > 0 || rect.height > 0) return element;
  }
  return first;
}

function toRect(element: HTMLElement): TourRect {
  const { top, left, width, height } = element.getBoundingClientRect();
  return { top, left, width, height };
}

/** A tour's anchor: found even after a navigation, followed as it moves or resizes. */
export function useTourTarget(anchor: string | null) {
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [rect, setRect] = useState<TourRect | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the target may change on navigation while the anchor stays.
  useEffect(() => {
    if (anchor === null) {
      setElement(null);
      return;
    }
    const found = findTarget(anchor);
    if (found !== null) {
      setElement(found);
      return;
    }
    setElement(null);
    const observer = new MutationObserver(() => {
      const next = findTarget(anchor);
      if (next === null) return;
      observer.disconnect();
      setElement(next);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [anchor, pathname]);
  useEffect(() => {
    if (element === null) {
      setRect(null);
      return;
    }
    const measure = () => setRect(toRect(element));
    measure();
    const observer =
      typeof ResizeObserver === "undefined"
        ? undefined
        : new ResizeObserver(measure);
    observer?.observe(element);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [element]);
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
