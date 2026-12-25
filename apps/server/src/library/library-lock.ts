import { oneAtATime } from "../one-at-a-time.ts";
import { type LibraryTarget, libraryKey } from "./note-file.ts";

const inTurn = oneAtATime();

/**
 * One change at a time in one library (workspace or personal agent): what
 * reads a note and then writes it sees nothing move in between.
 */
export const changingLibrary = <T>(
  dataDir: string,
  target: LibraryTarget,
  change: () => Promise<T>,
): Promise<T> => inTurn(`${dataDir}\0${libraryKey(target)}`, change);
