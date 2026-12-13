/**
 * Keeps new work from starting on its own while an update waits for the agents
 * to finish (D-237): schedules and goals ask it, a human's message never does.
 */
export function createHold(now: () => number = Date.now) {
  /** A schedule late by an hour is dropped: never hold that long. */
  const longestMs = 30 * 60_000;
  const onRelease: (() => void)[] = [];
  let since: number | undefined;
  return {
    held: () => since !== undefined && now() - since < longestMs,
    start() {
      since ??= now();
    },
    release() {
      if (since === undefined) return;
      since = undefined;
      for (const resume of onRelease) resume();
    },
    /** What goes on once nothing is held any more. */
    onRelease: (resume: () => void) => void onRelease.push(resume),
  };
}

export type Hold = ReturnType<typeof createHold>;
