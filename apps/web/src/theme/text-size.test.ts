import { describe, expect, it } from "vitest";
import {
  applyTextSize,
  readTextSize,
  TEXT_SIZE_STORAGE_KEY,
} from "./text-size.ts";

function memoryStorage(initial?: string) {
  const values = new Map<string, string>();
  if (initial !== undefined) values.set(TEXT_SIZE_STORAGE_KEY, initial);
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
}

describe("text size preference", () => {
  it("defaults to normal and ignores unknown values", () => {
    expect(readTextSize(memoryStorage())).toBe("normal");
    expect(readTextSize(memoryStorage("enormous"))).toBe("normal");
    expect(readTextSize(memoryStorage("large"))).toBe("large");
  });

  it("remembers the choice and marks the document root", () => {
    const storage = memoryStorage();
    const root = { dataset: {} as DOMStringMap };
    applyTextSize("large", root, storage);
    expect(root.dataset.textSize).toBe("large");
    expect(storage.getItem(TEXT_SIZE_STORAGE_KEY)).toBe("large");

    applyTextSize("normal", root, storage);
    expect(root.dataset.textSize).toBeUndefined();
    expect(storage.getItem(TEXT_SIZE_STORAGE_KEY)).toBe("normal");
  });
});
