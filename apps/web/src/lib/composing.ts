import type { KeyboardEvent as ReactKeyboardEvent } from "react";

/** Whether a key belongs to an input method composition (Japanese, Chinese). */
export function isComposing(
  event: KeyboardEvent | ReactKeyboardEvent<Element>,
): boolean {
  if ("nativeEvent" in event) return event.nativeEvent.isComposing;
  return event.isComposing;
}
