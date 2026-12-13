import type { Locale } from "@felis/shared";
import { and, eq, notExists } from "drizzle-orm";
import { openDm } from "../chat/dms.ts";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { goal, thread } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";

/**
 * The agent's own hidden thread in its private conversation with a human,
 * opened once (D-087): heartbeats and card work happen there.
 */
export function hiddenThread(
  db: Database,
  input: {
    userId: string;
    humanMemberId: string;
    agentId: string;
    locale: Locale;
    /** Another workspace than the agent's home, where a visitor works. */
    at?: string | undefined;
  },
) {
  const { channelId, threadId: mainId } = openDm(
    db,
    input.userId,
    input.agentId,
    input.at,
  );
  const found = db
    .select({ id: thread.id })
    .from(thread)
    .where(
      and(
        eq(thread.channelId, channelId),
        eq(thread.hidden, true),
        // A goal's turns have their own (D-232).
        notExists(db.select().from(goal).where(eq(goal.threadId, thread.id))),
      ),
    )
    .get();
  if (found) return { id: found.id, mainId };
  const id = newId();
  db.insert(thread)
    .values({
      id,
      channelId,
      title: translate(input.locale, "runs:model.heartbeat.title"),
      hidden: true,
      createdByMemberId: input.humanMemberId,
      createdAt: new Date(),
    })
    .run();
  return { id, mainId };
}
