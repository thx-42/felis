import {
  EventType,
  type MatrixEvent,
  RelationType,
  type Room,
} from "matrix-js-sdk";
import { z } from "zod";
import type { MatrixInboundFile, MatrixInboundUpdate } from "./matrix-port.ts";

const encryptedFileSchema = z.object({
  url: z.string().min(1),
  key: z.object({
    alg: z.string(),
    key_ops: z.array(z.string()).default(["encrypt", "decrypt"]),
    kty: z.string().default("oct"),
    k: z.string(),
    ext: z.boolean().default(true),
  }),
  iv: z.string(),
  hashes: z.record(z.string(), z.string()),
  v: z.string(),
});

const matrixMediaTypes = new Set(["m.image", "m.file", "m.audio", "m.video"]);

function defaultMatrixFileName(msgtype: string, eventId: string): string {
  const extension =
    msgtype === "m.image"
      ? "jpg"
      : msgtype === "m.audio"
        ? "ogg"
        : msgtype === "m.video"
          ? "mp4"
          : "bin";
  const safeId = eventId.replace(/[^A-Za-z0-9_-]/g, "");
  return `${msgtype.slice(2)}-${safeId || "file"}.${extension}`;
}

function inboundFilesOf(
  content: Record<string, unknown>,
  eventId: string,
  msgtype: string,
): MatrixInboundFile[] {
  if (!matrixMediaTypes.has(msgtype)) return [];
  const info =
    typeof content.info === "object" && content.info !== null
      ? (content.info as Record<string, unknown>)
      : {};
  const encrypted = encryptedFileSchema.safeParse(content.file);
  const encryptedFile = encrypted.success ? encrypted.data : undefined;
  const rawUrl = typeof content.url === "string" ? content.url : undefined;
  const url = rawUrl ?? encryptedFile?.url;
  if (!url) return [];
  const body = typeof content.body === "string" ? content.body : "";
  const filename =
    typeof content.filename === "string" && content.filename.trim().length > 0
      ? content.filename
      : undefined;
  const name =
    filename ??
    (body.trim().length > 0 ? body : defaultMatrixFileName(msgtype, eventId));
  return [
    {
      name,
      url,
      mimeType: typeof info.mimetype === "string" ? info.mimetype : undefined,
      size: typeof info.size === "number" ? info.size : undefined,
      encryptedFile,
    },
  ];
}

/** Turns a decrypted room message event into an inbound Gateway update. */
export function timelineUpdateOf(
  event: MatrixEvent,
  room: Room,
): MatrixInboundUpdate | undefined {
  if (event.getType() !== EventType.RoomMessage) return undefined;
  const eventId = event.getId();
  const senderId = event.getSender();
  if (!eventId || !senderId) return undefined;
  const content = event.getContent();
  const body = typeof content.body === "string" ? content.body : "";
  const msgtype = typeof content.msgtype === "string" ? content.msgtype : "";
  const files = inboundFilesOf(content, eventId, msgtype);
  if (body.trim().length === 0 && files.length === 0) return undefined;
  const relation = content["m.relates_to"];
  const threadId =
    relation?.rel_type === RelationType.Thread ? relation.event_id : undefined;
  const member = room.getMember(senderId);
  return {
    eventId,
    roomId: room.roomId,
    roomTitle: room.name || undefined,
    senderId,
    senderLabel: member?.name || undefined,
    body,
    ts: event.getTs(),
    joinedMembers: room.getJoinedMemberCount(),
    mentions: content["m.mentions"]?.user_ids ?? [],
    threadId,
    ...(files.length === 0 ? {} : { files }),
  };
}
