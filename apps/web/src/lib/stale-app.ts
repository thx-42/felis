const key = "felis.staleReload";
const PAUSE = 30_000;
let stale = false;

/** An update replaced the files of the page still open: its next screens are gone. */
export function watchStaleFiles(target: EventTarget = window): void {
  target.addEventListener("vite:preloadError", () => {
    stale = true;
  });
}

/**
 * Whether a failed screen should load the new version by itself. Only once in
 * a while: if a file is truly missing, the error stays on screen.
 */
export function shouldReload(storage: Storage, now = Date.now()): boolean {
  if (!stale || now - Number(storage.getItem(key) ?? 0) < PAUSE) return false;
  storage.setItem(key, String(now));
  return true;
}
