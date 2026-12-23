import type { ReactNode } from "react";

/** The column at the left of a computer, the page, or the bar under a phone's page. */
export function AppShell({
  side,
  main,
  dock,
}: {
  side?: ReactNode;
  main: ReactNode;
  dock?: ReactNode;
}) {
  return (
    <div className="m-dev">
      {side}
      <main className="m-main">
        {/* A page not redrawn yet scrolls here; the others bring their own frame. */}
        <div className="m-old">{main}</div>
        {dock}
      </main>
    </div>
  );
}
