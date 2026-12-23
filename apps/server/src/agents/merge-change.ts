import { isDeepStrictEqual } from "node:util";
import type { AgentFile } from "@felis/shared";
import { AppError } from "../errors.ts";

/** What an agent may change of another, or of itself: never the power zone. */
const parts = ["name", "description", "appearance"] as const;

/**
 * Puts a change on the file as it is now: only what the change touched moves,
 * the rest stays as it became meanwhile. What moved since on the same point
 * is not overwritten, unless a human forces it by undoing.
 */
export function mergeChange(
  now: AgentFile,
  change: { before: AgentFile; after: AgentFile; force?: boolean },
): AgentFile {
  const { before, after, force = false } = change;
  const pick = <T>(current: T, from: T, to: T): T => {
    if (isDeepStrictEqual(from, to)) return current;
    if (!force && !isDeepStrictEqual(current, from)) {
      throw new AppError("CHANGE_STALE", "agents:errors.changeStale");
    }
    return to;
  };
  const header = { ...now.header };
  for (const part of parts) {
    Object.assign(header, {
      [part]: pick(now.header[part], before.header[part], after.header[part]),
    });
  }
  const body = pick(now.body.trim(), before.body.trim(), after.body.trim());
  return { header, body: body === now.body.trim() ? now.body : body };
}
