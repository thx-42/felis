import { isScreenToolName } from "@felis/shared";
import { and, desc, eq, isNull } from "drizzle-orm";
import { homeOf } from "../agents/seat.ts";
import type { Database } from "../db/database.ts";
import { toolCall } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { aiSettingsOf } from "../providers/ai-settings.ts";

/** The same call with the same result this many times in a row is refused… */
const refuseAt = 6;
/** …and an agent that insists past that is stopped. */
const stopAt = 10;

/**
 * Whether the agent asks once more for what it just did over and over. Looking
 * at a screen does not count: what it shows is not in the call.
 */
export function repeats(
  db: Database,
  job: { runId: string; agentMemberId: string },
  call: { toolName: string; input: unknown; parentId?: string | undefined },
): boolean {
  if (isScreenToolName(call.toolName)) return false;
  const past = db
    .select({
      toolName: toolCall.toolName,
      input: toolCall.inputJson,
      verdict: toolCall.verdict,
      result: toolCall.resultText,
    })
    .from(toolCall)
    .where(
      and(
        eq(toolCall.runId, job.runId),
        call.parentId === undefined
          ? isNull(toolCall.parentId)
          : eq(toolCall.parentId, call.parentId),
      ),
    )
    .orderBy(desc(toolCall.id))
    .limit(stopAt)
    .all();
  const asked = JSON.stringify(call.input);
  const other = past.findIndex(
    (one) =>
      one.toolName !== call.toolName || JSON.stringify(one.input) !== asked,
  );
  const same = other === -1 ? past : past.slice(0, other);
  if (same.length < refuseAt) return false;
  const results = new Set(
    same.filter((one) => one.verdict !== "deny").map((one) => one.result),
  );
  if (results.size > 1) return false;
  if (!aiSettingsOf(db, homeOf(db, job.agentMemberId)).cutLoops) return false;
  if (same.length < stopAt) return true;
  throw new AppError("RUN_REPEATS", "runs:errors.repeats", {
    params: { tool: call.toolName },
  });
}
