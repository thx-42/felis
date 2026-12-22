import type { Message } from "grammy/types";
import { AppError } from "../../errors.ts";
import type { TelegramInboundFile } from "./telegram-port.ts";

type TelegramPhotoSize = NonNullable<Message["photo"]>[number];

function largestPhoto(
  photos: readonly TelegramPhotoSize[],
): TelegramPhotoSize | undefined {
  return photos.reduce<TelegramPhotoSize | undefined>((best, photo) => {
    if (!best) return photo;
    const area = (photo.width ?? 0) * (photo.height ?? 0);
    const bestArea = (best.width ?? 0) * (best.height ?? 0);
    return area >= bestArea ? photo : best;
  }, undefined);
}

function documentFile(message: Message): TelegramInboundFile | undefined {
  const document = message.document;
  if (!document) return undefined;
  return {
    fileId: document.file_id,
    name: document.file_name ?? `document-${document.file_unique_id}`,
    mimeType: document.mime_type,
    size: document.file_size,
  };
}

function audioFile(message: Message): TelegramInboundFile | undefined {
  const audio = message.audio;
  if (!audio) return undefined;
  return {
    fileId: audio.file_id,
    name: audio.file_name ?? `audio-${audio.file_unique_id}`,
    mimeType: audio.mime_type,
    size: audio.file_size,
  };
}

function voiceFile(message: Message): TelegramInboundFile | undefined {
  const voice = message.voice;
  if (!voice) return undefined;
  return {
    fileId: voice.file_id,
    name: `voice-${voice.file_unique_id}.ogg`,
    mimeType: voice.mime_type,
    size: voice.file_size,
  };
}

function videoFile(message: Message): TelegramInboundFile | undefined {
  const video = message.video;
  if (!video) return undefined;
  return {
    fileId: video.file_id,
    name: video.file_name ?? `video-${video.file_unique_id}.mp4`,
    mimeType: video.mime_type,
    size: video.file_size,
  };
}

/** Every file kind Telegram attaches to one message, at most one per kind. */
export function telegramFilesOf(message: Message): TelegramInboundFile[] {
  const photo = largestPhoto(message.photo ?? []);
  const files = [
    photo
      ? {
          fileId: photo.file_id,
          name: `photo-${photo.file_unique_id}.jpg`,
          mimeType: "image/jpeg",
          size: photo.file_size,
        }
      : undefined,
    documentFile(message),
    audioFile(message),
    voiceFile(message),
    videoFile(message),
  ];
  return files.filter(
    (file): file is TelegramInboundFile => file !== undefined,
  );
}

function downloadFailure(message: string): AppError {
  return new AppError("GATEWAY_DOWNLOAD_FAILED", "common:errors.internal", {
    cause: new Error(message),
  });
}

type TelegramFileApi = {
  readonly token: string;
  api: {
    getFile(fileId: string): Promise<{ file_path?: string | undefined }>;
  };
};

/** Calls getFile then downloads the bot file URL; errors never carry the token. */
export async function downloadTelegramFile(
  bot: TelegramFileApi,
  fileId: string,
): Promise<Uint8Array> {
  const file = await bot.api.getFile(fileId);
  if (!file.file_path) {
    throw downloadFailure("Telegram getFile returned no file_path");
  }
  let response: Response;
  try {
    response = await fetch(
      `https://api.telegram.org/file/bot${bot.token}/${file.file_path}`,
    );
  } catch {
    // Do not chain the cause: it could carry the bot token in the URL.
    throw downloadFailure("Telegram file download failed");
  }
  if (!response.ok) {
    throw downloadFailure(
      `Telegram file download responded ${response.status}`,
    );
  }
  return new Uint8Array(await response.arrayBuffer());
}
