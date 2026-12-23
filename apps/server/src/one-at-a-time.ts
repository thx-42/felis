/** One change at a time per key: the next one starts when the last has ended. */
export function oneAtATime() {
  const tails = new Map<string, Promise<unknown>>();
  return <T>(key: string, change: () => Promise<T>): Promise<T> => {
    const done = (tails.get(key) ?? Promise.resolve()).then(change);
    const tail = done
      .then(
        () => undefined,
        // The caller has the failure; the next change still runs.
        () => undefined,
      )
      .finally(() => {
        if (tails.get(key) === tail) tails.delete(key);
      });
    tails.set(key, tail);
    return done;
  };
}
