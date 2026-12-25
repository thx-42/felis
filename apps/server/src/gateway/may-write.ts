import { eq } from "drizzle-orm";
import { writesIn } from "../chat/access.ts";
import type { Database } from "../db/database.ts";
import { channel } from "../db/schema.ts";
import type { GatewayChatRow } from "./conversation.ts";

/** A room's rights hold from a messaging app as they do in felis (D-230). */
export function writesInChat(
  db: Database,
  chat: Pick<GatewayChatRow, "channelId">,
  memberId: string,
): boolean {
  const room = db
    .select()
    .from(channel)
    .where(eq(channel.id, chat.channelId))
    .get();
  return room !== undefined && writesIn(db, room, memberId);
}
