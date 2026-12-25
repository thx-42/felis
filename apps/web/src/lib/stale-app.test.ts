import { expect, test } from "vitest";
import { shouldReload, watchStaleFiles } from "./stale-app.ts";

function memory(): Storage {
  const kept = new Map<string, string>();
  return {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  } as Storage;
}

test("a missing file reloads the app once, not in a loop", () => {
  const page = new EventTarget();
  const storage = memory();
  watchStaleFiles(page);
  expect(shouldReload(storage, 100_000)).toBe(false);
  page.dispatchEvent(new Event("vite:preloadError"));
  expect(shouldReload(storage, 100_000)).toBe(true);
  expect(shouldReload(storage, 110_000)).toBe(false);
  expect(shouldReload(storage, 140_000)).toBe(true);
});
