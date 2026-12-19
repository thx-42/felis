import type { MemoryPlatform } from "@felis/shared";
import { eq } from "drizzle-orm";
import { threadPlace } from "../chat/access.ts";
import type { Database } from "../db/database.ts";
import { gatewayChat, gatewayConnection, type memory } from "../db/schema.ts";

/** The platform where a thread lives: a Gateway network or the Felis app. */
export function platformOfThread(
  db: Database,
  threadId: string,
): MemoryPlatform {
  const row = db
    .select({ network: gatewayConnection.network })
    .from(gatewayChat)
    .innerJoin(
      gatewayConnection,
      eq(gatewayConnection.id, gatewayChat.connectionId),
    )
    .where(eq(gatewayChat.threadId, threadId))
    .get();
  return row?.network ?? "felis";
}

/** Whether a memory may be recalled in this conversation. */
export function recalledIn(
  db: Database,
  threadId: string | undefined,
): (row: typeof memory.$inferSelect) => boolean {
  const here = threadId ? threadPlace(db, threadId)?.channel.id : undefined;
  const herePlatform = threadId ? platformOfThread(db, threadId) : undefined;
  return (row) =>
    (row.roomId === null || row.roomId === here) &&
    (!row.platformOnly ||
      row.platform === null ||
      row.platform === herePlatform);
}
