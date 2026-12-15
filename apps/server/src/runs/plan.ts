import type { Locale } from "@felis/shared";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { member, message } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";

/** A human message asking for a plan before any action (D-050). */
export function isPlanRequest(bodyMd: string): boolean {
  return /^\/plan(\s|$)/.test(bodyMd.trimStart());
}

/** What the agent reads under a `/plan` message, whatever its engine. */
export const planNote = (locale: Locale) =>
  translate(locale, "runs:model.planNote");

/** The thread is in plan mode while its last human message is a `/plan`. */
export function planning(db: Database, threadId: string): boolean {
  const last = db
    .select({ bodyMd: message.bodyMd })
    .from(message)
    .innerJoin(member, eq(member.id, message.authorMemberId))
    .where(and(eq(message.threadId, threadId), isNotNull(member.userId)))
    .orderBy(desc(message.id))
    .get();
  return last !== undefined && isPlanRequest(last.bodyMd);
}

/** Whether a caller that may not carry a thread (direct tool tests) plans. */
export function planningIn(
  db: Database,
  threadId: string | undefined,
): boolean {
  return threadId !== undefined && planning(db, threadId);
}
