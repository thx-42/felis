import { useSyncExternalStore } from "react";

const query = "(min-width: 768px)";
const wide = () =>
  typeof window.matchMedia === "function" ? window.matchMedia(query) : null;

/** A computer's layout, or a phone's: the skin reads it from the root (`m-d`, `m-p`). */
export function watchDevice(root: HTMLElement): void {
  const list = wide();
  const mark = () => {
    root.classList.add("m-app");
    root.classList.toggle("m-d", list?.matches !== false);
    root.classList.toggle("m-p", list?.matches === false);
  };
  mark();
  list?.addEventListener("change", mark);
}

function subscribe(onChange: () => void): () => void {
  const list = wide();
  list?.addEventListener("change", onChange);
  return () => list?.removeEventListener("change", onChange);
}

export function useDesktop(): boolean {
  return useSyncExternalStore(subscribe, () => wide()?.matches !== false);
}

/** For what happens on a tap, without drawing anything again when the window changes. */
export const onPhone = () => wide()?.matches === false;
