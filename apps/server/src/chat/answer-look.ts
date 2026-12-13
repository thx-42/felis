import { type AgentAppearance, cardSchema } from "@felis/shared";
import { desc, eq } from "drizzle-orm";
import { tryOn } from "../agents/try-on.ts";
import type { Database } from "../db/database.ts";
import { message } from "../db/schema.ts";

/**
 * A newborn asked about its look: the cat picked among those drawn, or the one
 * the human dressed themselves, becomes its own. The question keeps it, so the
 * preview and the history agree.
 */
export async function wearAnswer(
  db: Database,
  threadId: string,
  answer: { bodyMd: string; look?: AgentAppearance | undefined },
): Promise<void> {
  const last = db
    .select({
      id: message.id,
      authorMemberId: message.authorMemberId,
      card: message.card,
    })
    .from(message)
    .where(eq(message.threadId, threadId))
    .orderBy(desc(message.createdAt), desc(message.id))
    .get();
  const card = cardSchema.safeParse(last?.card);
  if (!last || card.data?.kind !== "choices" || card.data.dismissed) return;
  const picked = card.data.options.indexOf(answer.bodyMd.split("\n")[0] ?? "");
  const appearance = answer.look ?? card.data.looks?.[picked];
  if (!appearance) return;
  const worn = { ...card.data, appearance };
  await tryOn(db, last.authorMemberId, worn);
  db.update(message).set({ card: worn }).where(eq(message.id, last.id)).run();
}
