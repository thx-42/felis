import { z } from "zod";
import type {
  GatewayAdapterContext,
  GatewayInboundFile,
  GatewayInboundMessage,
} from "../types.ts";
import { unixSecondsToMs } from "./shared.ts";
import { downloadCloudMedia } from "./whatsapp-cloud-media.ts";

const cloudContactSchema = z.object({
  wa_id: z.string(),
  profile: z.object({ name: z.string().optional() }).optional(),
});

const cloudMediaSchema = z.object({
  id: z.string(),
  mime_type: z.string().optional(),
  filename: z.string().optional(),
  caption: z.string().optional(),
});

const cloudMessageSchema = z.object({
  id: z.string(),
  from: z.string(),
  timestamp: z.union([z.string(), z.number()]).optional(),
  type: z.string().optional(),
  text: z.object({ body: z.string() }).optional(),
  image: cloudMediaSchema.optional(),
  document: cloudMediaSchema.optional(),
  audio: cloudMediaSchema.optional(),
  video: cloudMediaSchema.optional(),
});

const cloudValueSchema = z.object({
  contacts: z.array(cloudContactSchema).optional(),
  messages: z.array(cloudMessageSchema).optional(),
});

export const cloudPayloadSchema = z.object({
  entry: z.array(
    z.object({
      changes: z.array(z.object({ value: cloudValueSchema.optional() })),
    }),
  ),
});

type CloudValue = z.infer<typeof cloudValueSchema>;
type CloudPayload = z.infer<typeof cloudPayloadSchema>;
type CloudMessage = z.infer<typeof cloudMessageSchema>;
type CloudMedia = z.infer<typeof cloudMediaSchema>;
type CloudMediaKind = "image" | "document" | "audio" | "video";

function contactsOf(value: CloudValue): Map<string, string> {
  const names = new Map<string, string>();
  for (const contact of value.contacts ?? []) {
    const name = contact.profile?.name;
    if (name) names.set(contact.wa_id, name);
  }
  return names;
}

function cloudMediaName(media: CloudMedia, kind: CloudMediaKind): string {
  if (media.filename) return media.filename;
  const extension =
    kind === "image"
      ? "jpg"
      : kind === "audio"
        ? "ogg"
        : kind === "video"
          ? "mp4"
          : "";
  const suffix = extension.length > 0 ? `.${extension}` : "";
  return `${kind}-${media.id}${suffix}`;
}

function cloudMediaFile(
  media: CloudMedia,
  kind: CloudMediaKind,
  context: GatewayAdapterContext,
  doFetch: typeof fetch,
): GatewayInboundFile {
  return {
    name: cloudMediaName(media, kind),
    mimeType: media.mime_type,
    download: () => downloadCloudMedia(context, media.id, doFetch),
  };
}

function cloudMediaOf(message: CloudMessage):
  | {
      kind: CloudMediaKind;
      media: CloudMedia;
    }
  | undefined {
  if (message.image) return { kind: "image", media: message.image };
  if (message.document) return { kind: "document", media: message.document };
  if (message.audio) return { kind: "audio", media: message.audio };
  if (message.video) return { kind: "video", media: message.video };
  return undefined;
}

function cloudInboundMessage(
  message: CloudMessage,
  label: string | undefined,
  context: GatewayAdapterContext,
  doFetch: typeof fetch,
): GatewayInboundMessage | undefined {
  const found = cloudMediaOf(message);
  const body = message.text?.body ?? found?.media.caption ?? "";
  if (body.trim().length === 0 && !found) return undefined;
  return {
    externalMessageId: message.id,
    externalChatId: message.from,
    externalUserId: message.from,
    externalLabel: label,
    bodyText: body,
    isGroup: false,
    mentionedBot: true,
    sentAt: unixSecondsToMs(message.timestamp),
    ...(found === undefined
      ? {}
      : {
          files: [cloudMediaFile(found.media, found.kind, context, doFetch)],
        }),
  };
}

/** Turns a signed WhatsApp Cloud webhook payload into inbound Gateway messages. */
export function cloudInboundOf(
  payload: CloudPayload,
  context: GatewayAdapterContext,
  doFetch: typeof fetch,
): GatewayInboundMessage[] {
  const messages: GatewayInboundMessage[] = [];
  for (const entry of payload.entry) {
    for (const change of entry.changes) {
      const value = change.value;
      if (!value?.messages) continue;
      const names = contactsOf(value);
      for (const message of value.messages) {
        const inbound = cloudInboundMessage(
          message,
          names.get(message.from),
          context,
          doFetch,
        );
        if (inbound) messages.push(inbound);
      }
    }
  }
  return messages;
}
