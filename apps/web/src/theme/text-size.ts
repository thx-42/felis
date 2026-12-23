export type TextSize = "normal" | "large";

export const TEXT_SIZE_STORAGE_KEY = "felis.textSize";

const SIZES: readonly TextSize[] = ["normal", "large"];

function isTextSize(value: string | null): value is TextSize {
  return value !== null && (SIZES as readonly string[]).includes(value);
}

export function readTextSize(storage: Pick<Storage, "getItem">): TextSize {
  const stored = storage.getItem(TEXT_SIZE_STORAGE_KEY);
  return isTextSize(stored) ? stored : "normal";
}

export function applyTextSize(
  size: TextSize,
  root: { dataset: DOMStringMap },
  storage: Pick<Storage, "setItem">,
): void {
  storage.setItem(TEXT_SIZE_STORAGE_KEY, size);
  if (size === "large") root.dataset.textSize = "large";
  else delete root.dataset.textSize;
}
