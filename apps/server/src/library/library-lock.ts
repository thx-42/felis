import { type LibraryTarget, libraryKey } from "./note-file.ts";

const tails = new Map<string, Promise<unknown>>();

/**
 * One change at a time in one library (workspace or personal agent): what
 * reads a note and then writes it sees nothing move in between.
 */
export function changingLibrary<T>(
  dataDir: string,
  target: LibraryTarget,
  change: () => Promise<T>,
): Promise<T> {
  const key = `${dataDir}\0${libraryKey(target)}`;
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
}
