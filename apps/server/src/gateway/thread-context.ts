import type { Locale } from "@felis/shared";
import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { gatewayChat, gatewayConnection } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";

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

/** What the agent is told about replying through a messaging platform. */
export function gatewayPromptOf(
  gateway: GatewayThreadContext | undefined,
  locale: Locale,
  workspaceId: string,
): string | undefined {
  if (!gateway) return undefined;
  return translate(locale, "gateway:prompt.gatewayContext", {
    network: gateway.network,
    connectionName: gateway.connectionName,
    origin: process.env.FELIS_ORIGIN || "http://localhost:8787",
    workspaceId,
  });
}
