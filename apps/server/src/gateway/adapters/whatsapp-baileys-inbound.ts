import type { GatewayInboundMessage } from "../types.ts";
import {
  type BaileysContent,
  type BaileysPort,
  type BaileysRawMessage,
  contentOf,
} from "./whatsapp-baileys-port.ts";

type BaileysMedia = {
  caption: string;
  name: string;
  mimeType: string;
  size?: number | undefined;
};

function mediaSize(
  value: number | string | { toString(): string } | null | undefined,
): number | undefined {
  if (value === null || value === undefined) return undefined;
  const parsed = typeof value === "number" ? value : Number(value.toString());
  return Number.isFinite(parsed) ? parsed : undefined;
}

function mediaOf(
  content: BaileysContent,
  id: string,
): BaileysMedia | undefined {
  const image = content.imageMessage;
  if (image) {
    return {
      caption: image.caption ?? "",
      name: `image-${id}.jpg`,
      mimeType: image.mimetype ?? "image/jpeg",
      size: mediaSize(image.fileLength),
    };
  }
  const document = content.documentMessage;
  if (document) {
    return {
      caption: document.caption ?? "",
      name: document.fileName ?? `document-${id}`,
      mimeType: document.mimetype ?? "application/octet-stream",
      size: mediaSize(document.fileLength),
    };
  }
  const audio = content.audioMessage;
  if (audio) {
    return {
      caption: "",
      name: `audio-${id}.ogg`,
      mimeType: audio.mimetype ?? "audio/ogg",
      size: mediaSize(audio.fileLength),
    };
  }
  const video = content.videoMessage;
  if (video) {
    return {
      caption: video.caption ?? "",
      name: video.fileName ?? `video-${id}.mp4`,
      mimeType: video.mimetype ?? "video/mp4",
      size: mediaSize(video.fileLength),
    };
  }
  return undefined;
}

function bodyOf(
  content: BaileysContent,
  media: BaileysMedia | undefined,
): string {
  return (
    content.conversation ??
    content.extendedTextMessage?.text ??
    media?.caption ??
    ""
  );
}

function sentAtOf(raw: BaileysRawMessage): number | undefined {
  const stamp = raw.messageTimestamp;
  if (stamp === null || stamp === undefined) return undefined;
  const num = typeof stamp === "number" ? stamp : Number(stamp.toString());
  return Number.isFinite(num) ? num * 1000 : undefined;
}

function bareJid(jid: string): string {
  return jid.replace(/:[^@]+(?=@)/, "");
}

function isBotMentioned(
  content: BaileysContent,
  botJid: string | undefined,
): boolean {
  if (!botJid) return false;
  const target = bareJid(botJid);
  // A caption mentions people on the media itself, not on a text message.
  return [
    content.extendedTextMessage,
    content.imageMessage,
    content.documentMessage,
    content.videoMessage,
  ].some((part) =>
    part?.contextInfo?.mentionedJid?.some((jid) => bareJid(jid) === target),
  );
}

/** Maps a raw Baileys message, with or without media, to a Gateway message. */
export function inboundOf(
  raw: BaileysRawMessage,
  botJid: string | undefined,
  port: BaileysPort,
): GatewayInboundMessage | undefined {
  const key = raw.key;
  if (!key || key.fromMe === true) return undefined;
  const remoteJid = key.remoteJid;
  if (!remoteJid || remoteJid === "status@broadcast") return undefined;
  const content = contentOf(raw);
  if (!content) return undefined;
  const media = mediaOf(content, key.id ?? "file");
  const body = bodyOf(content, media);
  if (body.trim().length === 0 && !media) return undefined;
  const isGroup = remoteJid.endsWith("@g.us");
  return {
    externalMessageId: key.id ?? "",
    externalChatId: remoteJid,
    externalUserId: key.participant ?? remoteJid,
    externalLabel: raw.pushName ?? undefined,
    bodyText: body,
    isGroup,
    mentionedBot: !isGroup || isBotMentioned(content, botJid),
    sentAt: sentAtOf(raw),
    ...(media === undefined
      ? {}
      : {
          files: [
            {
              name: media.name,
              mimeType: media.mimeType,
              size: media.size,
              download: () => port.downloadMedia(raw),
            },
          ],
        }),
  };
}
