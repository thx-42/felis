import type { ReactNode } from "react";
import { cn } from "../lib/cn.ts";

/** The column at the left of a computer, the page, or the bar under a phone's page. */
export function AppShell({
  side,
  folded = false,
  main,
  dock,
}: {
  side?: ReactNode;
  /** The column is out of sight, and only the page is left. */
  folded?: boolean;
  main: ReactNode;
  dock?: ReactNode;
}) {
  return (
    <div className={cn("m-dev", folded && "m-side-folded")}>
      {side}
      <main className="m-main">
        {/* A page not redrawn yet scrolls here; the others bring their own frame. */}
        <div className="m-old">{main}</div>
        {dock}
      </main>
    </div>
  );
}
