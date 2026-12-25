import type { ReactNode } from "react";
import { cn } from "../lib/cn.ts";

/** Where a message stands in its author's run of messages, and whose it is. */
export type Place = { first: boolean; last: boolean; mine: boolean };

/** Said words: at the left, or at the right when they are one's own. */
export function Bubble({
  place,
  tools,
  onTap,
  children,
}: {
  place: Place;
  /** Beside it while one points at it: the time and the menu. */
  tools?: ReactNode;
  /** A tap on a phone opens what can be done with it. */
  onTap?: ((event: React.MouseEvent) => void) | undefined;
  children: ReactNode;
}) {
  return (
    <div
      className={cn("m-brow", place.first && "m-first", place.mine && "m-own")}
    >
      {/* biome-ignore lint/a11y/noStaticElementInteractions: a shortcut; the « ⋯ » beside it is the accessible way */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: see above */}
      <div
        className={cn("m-b", place.mine && "m-me", place.last && "m-last")}
        onClick={onTap}
      >
        {children}
      </div>
      {tools}
    </div>
  );
}
