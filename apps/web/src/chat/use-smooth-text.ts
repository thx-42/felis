import { useEffect, useState } from "react";

/**
 * Text that arrives in bursts, shown as a steady flow: each frame reveals a
 * part of what is still hidden, so it never falls far behind.
 */
export function useSmoothText(text: string, streaming: boolean): string {
  const [shown, setShown] = useState(text.length);
  useEffect(() => {
    if (!streaming || shown >= text.length) return;
    const frame = requestAnimationFrame(() => {
      setShown(shown + Math.max(1, Math.ceil((text.length - shown) / 16)));
    });
    return () => cancelAnimationFrame(frame);
  }, [text, streaming, shown]);
  return streaming ? text.slice(0, shown) : text;
}
