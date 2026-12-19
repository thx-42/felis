import {
  IMESSAGE_DISK_ACCESS_ERROR,
  type ImessageBridgeAck,
  type ImessageBridgeOutboxItem,
  type ImessageBridgeStatus,
  imessageBridgeAckSchema,
  imessageBridgeIncomingSchema,
} from "@felis/shared";
import { and, asc, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { gatewayConnection, gatewayOutbox } from "../db/schema.ts";
import type { GatewayInboundMessage } from "./types.ts";

/** Turns a Mac bridge payload into the common inbound message shape. */
export function imessageInbound(payload: unknown): GatewayInboundMessage {
  const input = imessageBridgeIncomingSchema.parse(payload);
  return {
    externalMessageId: input.externalMessageId,
    externalChatId: input.externalChatId,
    externalThreadId: input.externalThreadId,
    externalUserId: input.externalUserId,
    externalLabel: input.externalLabel,
    bodyText: input.bodyText,
    isGroup: input.isGroup,
    mentionedBot: !input.isGroup,
    sentAt: input.sentAt,
  };
}

/** Pending messages the Mac app has to send out. */
export function imessageOutbox(
  db: Database,
  connectionId: string,
): ImessageBridgeOutboxItem[] {
  return db
    .select()
    .from(gatewayOutbox)
    .where(
      and(
        eq(gatewayOutbox.connectionId, connectionId),
        eq(gatewayOutbox.status, "pending"),
      ),
    )
    .orderBy(asc(gatewayOutbox.createdAt), asc(gatewayOutbox.id))
    .all()
    .map((row) => ({
      id: row.id,
      externalChatId: row.externalChatId,
      bodyText: row.bodyText,
      attachments: row.attachmentsJson,
      createdAt: row.createdAt.getTime(),
    }));
}

/** What the Mac app reports after trying to send an outbox item. */
export function imessageAck(
  db: Database,
  connectionId: string,
  payload: unknown,
): void {
  const ack: ImessageBridgeAck = imessageBridgeAckSchema.parse(payload);
  db.update(gatewayOutbox)
    .set({
      status: ack.status,
      attachmentsJson: [],
      error: ack.status === "failed" ? (ack.error ?? null) : null,
      sentAt: ack.status === "sent" ? new Date() : null,
    })
    .where(
      and(
        eq(gatewayOutbox.id, ack.id),
        eq(gatewayOutbox.connectionId, connectionId),
      ),
    )
    .run();
}

/** The Mac says whether it can read Messages: shown on the connection. */
export function imessageStatus(
  db: Database,
  connectionId: string,
  input: ImessageBridgeStatus,
): void {
  db.update(gatewayConnection)
    .set(
      input.diskAccess
        ? { status: "connected", lastError: null, updatedAt: new Date() }
        : {
            status: "error",
            lastError: IMESSAGE_DISK_ACCESS_ERROR,
            updatedAt: new Date(),
          },
    )
    .where(eq(gatewayConnection.id, connectionId))
    .run();
}
