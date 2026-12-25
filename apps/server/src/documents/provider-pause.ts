import { setTimeout as sleep } from "node:timers/promises";
import { APICallError, NoObjectGeneratedError, RetryError } from "ai";
import { AppError } from "../errors.ts";

const FIRST_WAIT_MS = 30_000;
const LONGEST_WAIT_MS = 15 * 60_000;
/** About six hours of waiting, past which the file is given up. */
const MAX_TRIES = 30;

/**
 * One refusal makes every reading of that library wait, and only those: another
 * workspace pays another provider.
 */
const pausedUntil = new Map<string, number>();
let changed: () => void = () => undefined;

/** Called when a library's readings begin to wait, and when they may go on. */
export function onPauseChange(listener: () => void): void {
  changed = listener;
}

export function isPaused(library: string): boolean {
  return (pausedUntil.get(library) ?? 0) > Date.now();
}

function pause(library: string, ms: number): void {
  const until = Date.now() + ms;
  if (ms <= 0 || until <= (pausedUntil.get(library) ?? 0)) return;
  pausedUntil.set(library, until);
  setTimeout(() => {
    if (isPaused(library)) return;
    pausedUntil.delete(library);
    changed();
  }, ms + 1).unref();
  changed();
}

/** What is told of a refusal: the status, when the provider answered one. */
export type Outage = Pick<APICallError, "statusCode" | "responseHeaders">;

/** The provider's own failure (quota, rate, outage), not this file's. */
function outage(error: unknown): Outage | undefined {
  const cause = RetryError.isInstance(error) ? error.lastError : error;
  // A subscription (ChatGPT, Claude) says it in felis's own words.
  if (cause instanceof AppError && cause.code === "QUOTA_REACHED") {
    return { statusCode: 429 };
  }
  if (!APICallError.isInstance(cause)) return undefined;
  const status = cause.statusCode;
  return status === undefined ||
    status === 402 ||
    status === 429 ||
    status >= 500
    ? cause
    : undefined;
}

function waitFor(error: Outage, tries: number): number {
  const header = error.responseHeaders?.["retry-after"];
  const asked = Number(header);
  // "0" says nothing of when: asked at once, thirty tries last a second.
  if (header && Number.isFinite(asked) && asked > 0)
    return Math.min(asked * 1000, LONGEST_WAIT_MS);
  return Math.min(FIRST_WAIT_MS * 2 ** tries, LONGEST_WAIT_MS);
}

/**
 * Asks again later instead of failing: a quota reached during a large import
 * would otherwise leave every following file unclassified.
 */
export async function whenProviderAnswers<T>(
  library: string,
  ask: () => Promise<T>,
  onWait: (error: Outage, ms: number) => void,
): Promise<T> {
  for (let tries = 0; ; tries += 1) {
    while (isPaused(library))
      await sleep((pausedUntil.get(library) ?? 0) - Date.now() + 1, undefined, {
        ref: false,
      });
    try {
      return await ask();
    } catch (error) {
      const failure = outage(error);
      if (!failure || tries >= MAX_TRIES) throw error;
      const ms = waitFor(failure, tries);
      onWait(failure, ms);
      pause(library, ms);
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
