import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { gatewayChat, gatewayConnection } from "../db/schema.ts";

export type GatewayThreadContext = {
  connectionId: string;
  network: typeof gatewayConnection.$inferSelect.network;
  connectionName: string;
  workspaceId: string;
};

/** The Gateway connection a felis thread belongs to, if it is one of its chats. */
export function gatewayOfThread(
  db: Database,
  threadId: string,
): GatewayThreadContext | undefined {
  return db
    .select({
      connectionId: gatewayConnection.id,
      network: gatewayConnection.network,
      connectionName: gatewayConnection.name,
      workspaceId: gatewayConnection.workspaceId,
    })
    .from(gatewayChat)
    .innerJoin(
      gatewayConnection,
      eq(gatewayConnection.id, gatewayChat.connectionId),
    )
    .where(eq(gatewayChat.threadId, threadId))
    .get();
}
