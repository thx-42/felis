import { desc, inArray } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import { toolCall } from "../db/schema.ts";
import { tagWorkflowInput } from "../guard/entered.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { askWithoutTools, type ToollessDeps } from "../runs/toolless.ts";
import {
  criteriaOf,
  type GoalRow,
  goalOf,
  markCriterion,
  patchGoal,
  treeOf,
} from "./goal-rows.ts";

const verdictSchema = z.object({
  criteria: z.array(
    z.object({ number: z.int(), met: z.boolean(), reason: z.string() }),
  ),
});

const maxCalls = 120;
const maxResult = 400;

/** What the agents really did, oldest first: the tools and their outcome. */
function journalOf(db: Database, rootId: string): string {
  const threads = treeOf(db, rootId).flatMap((one) =>
    one.threadId === null ? [] : [one.threadId],
  );
  if (threads.length === 0) return "";
  return db
    .select()
    .from(toolCall)
    .where(inArray(toolCall.threadId, threads))
    .orderBy(desc(toolCall.id))
    .limit(maxCalls)
    .all()
    .reverse()
    .map((row) => {
      const code = row.exitCode === null ? "" : ` exit ${row.exitCode}`;
      const result = (row.resultText ?? "").slice(-maxResult);
      return `- ${row.toolName} [${row.status}${code}] ${row.summary}\n${result}`;
    })
    .join("\n");
}

/**
 * Another reader than the one who did the work says which criteria are met,
 * from what was done and not only from the report (D-232). True when all are;
 * otherwise the goal goes on, told what is missing.
 */
export async function judgeGoal(
  deps: ToollessDeps,
  row: GoalRow,
): Promise<boolean> {
  const { db } = deps;
  const locale = workspaceLocale(db, row.workspaceId);
  const criteria = criteriaOf(db, row.id);
  const answer = verdictSchema.parse(
    await askWithoutTools(deps, {
      workspaceId: row.workspaceId,
      agentMemberId: row.ownerMemberId,
      userId: row.requesterUserId ?? undefined,
      instructions: translate(locale, "goals:model.judge"),
      message: [
        row.objective,
        criteria.map((one, index) => `${index + 1}. ${one.text}`).join("\n"),
        tagWorkflowInput(
          `${row.report ?? ""}\n\n---\n\n${journalOf(db, row.id)}`,
        ),
      ].join("\n\n"),
      schema: verdictSchema,
      locale,
      signal: AbortSignal.timeout(180_000),
    }),
  );
  // Stopped, reopened or deleted meanwhile: this verdict is about the past.
  if (goalOf(db, row.id)?.status !== "checking") return false;
  // One answer per criterion and no other: a doubled, missing or unknown
  // number makes the whole verdict unreliable, and nothing passes on it.
  const numbers = answer.criteria.map((entry) => entry.number);
  const wellFormed =
    numbers.length === criteria.length &&
    criteria.every((_, index) => numbers.includes(index + 1)) &&
    new Set(numbers).size === numbers.length;
  const missing: string[] = [];
  criteria.forEach((one, index) => {
    const found = answer.criteria.find((entry) => entry.number === index + 1);
    const met = wellFormed && found?.met === true;
    markCriterion(db, one.id, met, met ? null : (found?.reason ?? null));
    if (!met) missing.push(`- ${one.text} : ${found?.reason ?? "?"}`);
  });
  if (missing.length === 0) return true;
  patchGoal(db, row.id, {
    status: "active",
    due: true,
    news: translate(locale, "goals:model.notMet", {
      missing: missing.join("\n"),
    }),
  });
  return false;
}
