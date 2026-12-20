import type { Locale } from "@felis/shared";
import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { gatewayConnection } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { managesWorkspace } from "./store-helpers.ts";
import type { GatewayConnectionRow, GatewayInboundMessage } from "./types.ts";

function discordChannel(msg: GatewayInboundMessage) {
  return msg.externalThreadId || msg.externalChatId;
}

export function configureDiscord(
  db: Database,
  connection: GatewayConnectionRow,
  msg: GatewayInboundMessage,
  linked: { memberId: string; userId: string | null },
  locale: Locale,
) {
  if (
    connection.network !== "discord" ||
    !msg.isGroup ||
    connection.groupPolicy === "never"
  )
    return;
  const command = msg.bodyText.trim().toLowerCase();
  if (command !== "/here" && command !== "/unhere") return;
  if (
    !linked.userId ||
    !managesWorkspace(db, connection.workspaceId, linked.memberId)
  ) {
    return translate(locale, "gateway:errors.forbidden");
  }
  const channels = new Set(connection.configJson.discordReplyChannels);
  const id = discordChannel(msg);
  if (command === "/here") channels.add(id);
  else channels.delete(id);
  db.update(gatewayConnection)
    .set({
      configJson: {
        ...connection.configJson,
        discordReplyChannels: [...channels],
      },
      updatedAt: new Date(),
    })
    .where(eq(gatewayConnection.id, connection.id))
    .run();
  return translate(
    locale,
    command === "/here" ? "gateway:commands.here" : "gateway:commands.unhere",
  );
}

export function groupAllowed(
  connection: GatewayConnectionRow,
  msg: GatewayInboundMessage,
): boolean {
  if (msg.isGroup !== true) return true;
  if (connection.groupPolicy === "never") return false;
  if (
    connection.network === "discord" &&
    connection.configJson.discordReplyChannels?.includes(discordChannel(msg))
  )
    return true;
  if (connection.groupPolicy === "mention") return msg.mentionedBot === true;
  return true;
}
