import type { Locale } from "@felis/shared";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import { member, message } from "../db/schema.ts";
import { workspaceTimezone } from "../db/workspace-timezone.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { authorize } from "../permissions/authorize.ts";
import { planningIn } from "../runs/plan.ts";
import { addWakeup } from "./scheduler.ts";

export function wakeupInputFor(locale: Locale) {
  return z.object({
    inMinutes: z
      .int()
      .min(1)
      .max(525_600) // a year: an improvement is checked months later (D-321)
      .describe(translate(locale, "runs:tools.wakeupMinutes")),
    note: z
      .string()
      .trim()
      .min(1)
      .max(1000)
      .describe(translate(locale, "runs:tools.wakeupNote")),
  });
}

type Where = {
  db: Database;
  workspaceId: string;
  agentMemberId: string;
  threadId: string;
};

/** The human who last wrote in the thread: the reminder speaks to them. */
function lastHuman(db: Database, threadId: string): string | undefined {
  return db
    .select({ id: member.id })
    .from(message)
    .innerJoin(member, eq(member.id, message.authorMemberId))
    .where(and(eq(message.threadId, threadId), isNotNull(member.userId)))
    .orderBy(desc(message.createdAt), desc(message.id))
    .get()?.id;
}

/** « Rappelle-moi dans 2 minutes » : the agent comes back in this thread (D-087). */
export function wakeupTool(where: Where, input: unknown) {
  const { db, workspaceId, agentMemberId, threadId } = where;
  const locale = workspaceLocale(db, workspaceId);
  const self = { actorMemberId: agentMemberId, targetMemberId: agentMemberId };
  const by = lastHuman(db, threadId);
  if (
    authorize({
      ...self,
      action: "wakeup.schedule",
      planning: planningIn(db, threadId),
    }) !== "allow" ||
    !by
  ) {
    return {
      text: translate(locale, "runs:model.refusedByRule"),
      failed: true,
    };
  }
  const { inMinutes, note } = wakeupInputFor(locale).parse(input);
  const now = new Date();
  const at = new Date(now.getTime() + inMinutes * 60_000);
  const timezone = workspaceTimezone(db, workspaceId);
  addWakeup(db, {
    workspaceId,
    agentMemberId,
    at,
    timezone,
    payload: { threadId, note, by },
    now,
  });
  const when = at.toLocaleTimeString(locale, {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
  });
  return {
    text: translate(locale, "runs:model.wakeup.set", { when }),
    failed: false,
  };
}
