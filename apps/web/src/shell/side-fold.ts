import { useSyncExternalStore } from "react";

const key = "felis.sideFolded";
const listeners = new Set<() => void>();
let folded = globalThis.localStorage?.getItem(key) === "1";

/** Folds the computer's column away, or brings it back; kept between visits. */
export function toggleSide(): void {
  folded = !folded;
  globalThis.localStorage?.setItem(key, folded ? "1" : "0");
  for (const tell of listeners) tell();
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

export const useSideFolded = () =>
  useSyncExternalStore(subscribe, () => folded);
