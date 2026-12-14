import type { Database } from "../db/database.ts";
import { touchComputer } from "./rows.ts";

/**
 * The screens humans have open: a computer being watched stays on, and is
 * given back to the agents (`onLastClosed`) when its last screen closes.
 */
export function createViewers(
  db: Database,
  onLastClosed: (computerId: string) => void,
) {
  const open = new Map<string, number>();
  return {
    has: (computerId: string) => open.has(computerId),
    /** Counts one screen, until the function returned is called. */
    watch(computerId: string): () => void {
      open.set(computerId, (open.get(computerId) ?? 0) + 1);
      touchComputer(db, computerId);
      return () => {
        touchComputer(db, computerId);
        const left = (open.get(computerId) ?? 1) - 1;
        if (left > 0) {
          open.set(computerId, left);
          return;
        }
        open.delete(computerId);
        onLastClosed(computerId);
      };
    },
  };
}

export type Viewers = ReturnType<typeof createViewers>;
