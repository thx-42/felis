import { setTimeout as sleep } from "node:timers/promises";
import { APICallError, NoObjectGeneratedError, RetryError } from "ai";

const FIRST_WAIT_MS = 30_000;
const LONGEST_WAIT_MS = 15 * 60_000;
/** About six hours of waiting, past which the file is given up. */
const MAX_TRIES = 30;

/** Shared by every reading: one refusal makes them all wait. */
let pausedUntil = 0;

/** The provider's own failure (quota, rate, outage), not this file's. */
function outage(error: unknown): APICallError | undefined {
  const cause = RetryError.isInstance(error) ? error.lastError : error;
  if (!APICallError.isInstance(cause)) return undefined;
  const status = cause.statusCode;
  return status === undefined ||
    status === 402 ||
    status === 429 ||
    status >= 500
    ? cause
    : undefined;
}

function waitFor(error: APICallError, tries: number): number {
  const header = error.responseHeaders?.["retry-after"];
  const asked = Number(header);
  if (header && Number.isFinite(asked))
    return Math.min(asked * 1000, LONGEST_WAIT_MS);
  return Math.min(FIRST_WAIT_MS * 2 ** tries, LONGEST_WAIT_MS);
}

/**
 * Asks again later instead of failing: a quota reached during a large import
 * would otherwise leave every following file unclassified.
 */
export async function whenProviderAnswers<T>(
  ask: () => Promise<T>,
  onWait: (error: APICallError, ms: number) => void,
): Promise<T> {
  for (let tries = 0; ; tries += 1) {
    const pause = pausedUntil - Date.now();
    if (pause > 0) await sleep(pause, undefined, { ref: false });
    try {
      return await ask();
    } catch (error) {
      const failure = outage(error);
      if (!failure || tries >= MAX_TRIES) throw error;
      const ms = waitFor(failure, tries);
      pausedUntil = Math.max(pausedUntil, Date.now() + ms);
      onWait(failure, ms);
    }
  }
}

/** A stream cut before its end is no JSON: the same question usually passes. */
export async function askAgainIfCut<T>(ask: () => Promise<T>): Promise<T> {
  try {
    return await ask();
  } catch (error) {
    if (!NoObjectGeneratedError.isInstance(error)) throw error;
    return await ask();
  }
}
