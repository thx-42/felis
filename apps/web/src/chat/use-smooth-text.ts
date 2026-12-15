import { useEffect, useState } from "react";

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Text that arrives in bursts, shown as a steady flow: each frame reveals a
 * part of what is still hidden, so it never falls far behind.
 */
export function useSmoothText(text: string, streaming: boolean): string {
  const reduced = prefersReducedMotion();
  const [shown, setShown] = useState(text.length);
  useEffect(() => {
    if (!streaming || reduced || shown >= text.length) return;
    const frame = requestAnimationFrame(() => {
      setShown(shown + Math.max(1, Math.ceil((text.length - shown) / 16)));
    });
    return () => cancelAnimationFrame(frame);
  }, [text, streaming, reduced, shown]);
  return streaming && !reduced ? text.slice(0, shown) : text;
}
