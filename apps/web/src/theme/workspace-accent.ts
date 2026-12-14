import { useLayoutEffect } from "react";

/**
 * Inside a workspace, its colour is the accent: buttons, links and focus rings.
 * Set on the root so dialogs, drawn outside the page, wear it too.
 */
export function useWorkspaceAccent(color: string | undefined): void {
  // Before the page is painted: never a frame in the colour one just left.
  useLayoutEffect(() => {
    if (color === undefined) return;
    const root = document.documentElement;
    const values = {
      "--accent": color,
      "--accent-strong": `color-mix(in srgb, ${color}, black 18%)`,
      "--accent-soft": `color-mix(in srgb, ${color} 14%, transparent)`,
      // Every workspace colour is light: dark words read on all of them.
      "--accent-ink": "var(--on-workspace)",
    };
    for (const [name, value] of Object.entries(values)) {
      root.style.setProperty(name, value);
    }
    return () => {
      for (const name of Object.keys(values)) root.style.removeProperty(name);
    };
  }, [color]);
}
