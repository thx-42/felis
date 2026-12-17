import {
  type KeyboardEvent,
  type PointerEvent,
  useCallback,
  useState,
} from "react";

const key = "felis-making-conversation-width";
const narrowest = 300;
const widest = 760;
const usual = 380;

const clamp = (width: number) =>
  Math.round(Math.min(widest, Math.max(narrowest, width)));

function stored(): number {
  const kept = Number(localStorage.getItem(key));
  return Number.isFinite(kept) && kept > 0 ? clamp(kept) : usual;
}

/**
 * The conversation's width beside an artifact, dragged by its edge or moved
 * with the arrow keys, kept between visits.
 */
export function useColumnWidth() {
  const [width, setWidth] = useState(stored);
  const settle = useCallback((next: number) => {
    const kept = clamp(next);
    setWidth(kept);
    localStorage.setItem(key, String(kept));
  }, []);
  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    const handle = event.currentTarget;
    const from = event.clientX - width;
    handle.setPointerCapture(event.pointerId);
    const move = (moved: globalThis.PointerEvent) =>
      settle(moved.clientX - from);
    const stop = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", stop);
      handle.removeEventListener("pointercancel", stop);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", stop);
    handle.addEventListener("pointercancel", stop);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const step = event.shiftKey ? 64 : 16;
    if (event.key === "ArrowLeft") settle(width - step);
    else if (event.key === "ArrowRight") settle(width + step);
    else return;
    event.preventDefault();
  };
  const handle = {
    tabIndex: 0,
    "aria-valuemin": narrowest,
    "aria-valuemax": widest,
    "aria-valuenow": width,
    onPointerDown,
    onKeyDown,
    onDoubleClick: () => settle(usual),
  } as const;
  return { width, handle };
}
