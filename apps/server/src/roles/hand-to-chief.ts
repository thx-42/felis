import { and, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { cardAssignee, channel, goal } from "../db/schema.ts";

/** What was the team's is now its chief's: the rooms it answers, its cards. */
export function handToChief(
  db: Database,
  team: { id: string; chiefMemberId: string | null },
): void {
  db.update(channel)
    .set({
      principalGroupId: null,
      principalAgentMemberId: team.chiefMemberId,
    })
    .where(eq(channel.principalGroupId, team.id))
    .run();
  db.update(goal).set({ groupId: null }).where(eq(goal.groupId, team.id)).run();
  const cards = db
    .select({ cardId: cardAssignee.cardId })
    .from(cardAssignee)
    .where(eq(cardAssignee.groupId, team.id))
    .all();
  db.delete(cardAssignee).where(eq(cardAssignee.groupId, team.id)).run();
  const { chiefMemberId } = team;
  if (chiefMemberId === null) return;
  for (const { cardId } of cards) {
    const already = db
      .select({ id: cardAssignee.id })
      .from(cardAssignee)
      .where(
        and(
          eq(cardAssignee.cardId, cardId),
          eq(cardAssignee.memberId, chiefMemberId),
        ),
      )
      .get();
    if (already) continue;
    db.insert(cardAssignee)
      .values({ id: newId(), cardId, memberId: chiefMemberId })
      .run();
  }
}
