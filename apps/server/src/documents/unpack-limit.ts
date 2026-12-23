import { setImmediate as nextTurn } from "node:timers/promises";
import { Unzip, UnzipInflate, unzipSync } from "fflate";
import { AppError } from "../errors.ts";

/** An office file is a zip: a few kilobytes can unpack to gigabytes. */
export const maxUnpacked = 150 * 1024 * 1024;

const slice = 64 * 1024;

const tooLarge = () =>
  new AppError("DOCUMENT_UNREADABLE", "library:errors.documentUnreadable");

/** What the archive says of itself, read without unpacking anything. */
function declaredBytes(bytes: Uint8Array): number {
  let total = 0;
  unzipSync(bytes, {
    filter: ({ originalSize }) => {
      total += originalSize;
      return false;
    },
  });
  return total;
}

/**
 * Refuses an archive too large once unpacked, before a library that has no
 * limit of its own opens it. What it declares may lie: it is also unpacked
 * here, piece by piece and kept nowhere, up to the limit.
 */
export async function assertUnpacks(
  bytes: Uint8Array,
  limit = maxUnpacked,
): Promise<void> {
  if (declaredBytes(bytes) > limit) throw tooLarge();
  let total = 0;
  const unzip = new Unzip((file) => {
    file.ondata = (error, chunk) => {
      if (error) throw error;
      total += chunk.length;
      if (total > limit) throw tooLarge();
    };
    file.start();
  });
  unzip.register(UnzipInflate);
  for (let at = 0; at < bytes.length; at += slice) {
    unzip.push(bytes.subarray(at, at + slice), at + slice >= bytes.length);
    await nextTurn();
  }
}
