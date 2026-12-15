type Held = { runId: string; answer: string | undefined };

/**
 * Answers to waiting runs, kept while another run works in the same thread:
 * in the order they came, one per run, the latest answer of a run winning.
 */
export function createHeldAnswers() {
  const held = new Map<string, Held[]>();
  return {
    hold(threadId: string, runId: string, answer: string | undefined): void {
      const list = (held.get(threadId) ?? []).filter(
        (one) => one.runId !== runId,
      );
      held.set(threadId, [...list, { runId, answer }]);
    },
    /**
     * Gives the held answers in order once the thread is free, until one
     * starts its run; one whose run no longer waits (cancelled) is skipped.
     * False if none started.
     */
    release(
      threadId: string,
      resume: (runId: string, answer?: string) => boolean,
    ): boolean {
      const list = held.get(threadId) ?? [];
      while (list.length > 0) {
        const found = list.shift();
        if (list.length === 0) held.delete(threadId);
        if (found && resume(found.runId, found.answer)) return true;
      }
      return false;
    },
  };
}
