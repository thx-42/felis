import { type GatewayAttachment, INLINE_FILE_PREFIX } from "@felis/shared";
import type { Database } from "../../db/database.ts";
import { newId } from "../../db/id.ts";
import { gatewayOutbox } from "../../db/schema.ts";
import type { GatewayAdapter, GatewayAdapterContext } from "../types.ts";
import {
  createImessagePhotonAdapter,
  type ImessagePhotonDeps,
} from "./imessage-photon.ts";
import { normalizeGatewayFile } from "./shared.ts";

export type ImessageDeps = {
  photon?: ImessagePhotonDeps | undefined;
};

function enqueue(
  db: Database,
  context: GatewayAdapterContext,
  externalChatId: string,
  bodyText: string,
  attachments: GatewayAttachment[],
): void {
  db.insert(gatewayOutbox)
    .values({
      id: newId(),
      connectionId: context.connection.id,
      externalChatId,
      bodyText,
      attachmentsJson: attachments,
      status: "pending",
      createdAt: new Date(),
    })
    .run();
}

/** Outbox-backed iMessage: the Mac bridge polls pending rows and sends them. */
function createMacImessageAdapter(
  context: GatewayAdapterContext,
  db: Database,
): GatewayAdapter {
  return {
    supportsButtons: false,
    async start() {},
    async stop() {},
    async send(message) {
      enqueue(
        db,
        context,
        message.externalChatId,
        message.bodyText,
        message.attachments ?? [],
      );
    },
    async sendFile(target, file) {
      const clean = normalizeGatewayFile(file);
      enqueue(db, context, target.externalChatId, "", [
        {
          url: `${INLINE_FILE_PREFIX}${clean.bytes.toString("base64")}`,
          name: clean.name,
          mimeType: clean.mimeType,
        },
      ]);
    },
  };
}

export function createImessageAdapter(
  context: GatewayAdapterContext,
  db: Database,
  deps: ImessageDeps = {},
): GatewayAdapter {
  if (context.connection.mode === "photon") {
    return createImessagePhotonAdapter(context, deps.photon);
  }
  return createMacImessageAdapter(context, db);
}
