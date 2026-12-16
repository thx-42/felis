import type { Database } from "../../db/database.ts";
import { newId } from "../../db/id.ts";
import { gatewayOutbox } from "../../db/schema.ts";
import type { GatewayAdapter, GatewayAdapterContext } from "../types.ts";

/** Outbox-backed iMessage: the Mac bridge polls pending rows and sends them. */
export function createImessageAdapter(
  context: GatewayAdapterContext,
  db: Database,
): GatewayAdapter {
  return {
    supportsButtons: false,
    async start() {},
    async stop() {},
    async send(message) {
      db.insert(gatewayOutbox)
        .values({
          id: newId(),
          connectionId: context.connection.id,
          externalChatId: message.externalChatId,
          bodyText: message.bodyText,
          attachmentsJson: message.attachments ?? [],
          status: "pending",
          createdAt: new Date(),
        })
        .run();
    },
  };
}
