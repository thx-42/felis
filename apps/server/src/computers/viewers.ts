/**
 * The screens humans have open: an agent being watched stays awake, and gets
 * its screen back (`onLastClosed`) when the last one closes.
 */
export function createViewers(deps: {
  onOpen(seatId: string): void;
  onClose(seatId: string): void;
  onLastClosed(seatId: string): void;
}) {
  const open = new Map<string, number>();
  return {
    has: (seatId: string) => open.has(seatId),
    /** Counts one screen, until the function returned is called. */
    watch(seatId: string): () => void {
      open.set(seatId, (open.get(seatId) ?? 0) + 1);
      deps.onOpen(seatId);
      return () => {
        deps.onClose(seatId);
        const left = (open.get(seatId) ?? 1) - 1;
        if (left > 0) {
          open.set(seatId, left);
          return;
        }
        open.delete(seatId);
        deps.onLastClosed(seatId);
      };
    },
  };
}

export type Viewers = ReturnType<typeof createViewers>;
