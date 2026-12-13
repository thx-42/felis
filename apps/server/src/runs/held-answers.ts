type Held = { runId: string; answer: string | undefined };

/** Answers to waiting runs, kept while another run works in the same thread. */
export function createHeldAnswers() {
  const held = new Map<string, Held>();
  return {
    hold(threadId: string, runId: string, answer: string | undefined): void {
      held.set(threadId, { runId, answer });
    },
    /** Gives the held answer, once the thread is free; false if none. */
    release(
      threadId: string,
      resume: (runId: string, answer?: string) => void,
    ): boolean {
      const found = held.get(threadId);
      if (found === undefined) return false;
      held.delete(threadId);
      resume(found.runId, found.answer);
      return true;
    },
  };
}
