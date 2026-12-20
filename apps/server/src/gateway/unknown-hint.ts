const hintEveryMs = 60 * 60_000;
const maxRemembered = 1000;
const lastHint = new Map<string, number>();

/**
 * Whether to tell a stranger, in private, how to link their account: at most
 * once an hour each, so a flood of messages gets one answer.
 */
export function shouldHintStranger(
  connectionId: string,
  externalUserId: string,
  now: number,
): boolean {
  const key = `${connectionId}\u0000${externalUserId}`;
  const last = lastHint.get(key);
  if (last !== undefined && now - last < hintEveryMs) return false;
  if (lastHint.size >= maxRemembered) {
    for (const [old, at] of lastHint) {
      if (now - at >= hintEveryMs) lastHint.delete(old);
    }
    if (lastHint.size >= maxRemembered) return false;
  }
  lastHint.set(key, now);
  return true;
}
