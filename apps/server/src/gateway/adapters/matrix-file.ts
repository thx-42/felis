import {
  encodeUnpaddedBase64,
  encodeUnpaddedBase64Url,
  type MatrixClient,
  MsgType,
} from "matrix-js-sdk";
import type { RoomMessageEventContent } from "matrix-js-sdk/lib/@types/events.ts";
import { AppError } from "../../errors.ts";
import type { GatewayFile } from "../types.ts";

export type MatrixFileKind = "image" | "file";

export type MatrixEncryptedFile = {
  url: string;
  key: {
    alg: string;
    key_ops: string[];
    kty: string;
    k: string;
    ext: boolean;
  };
  iv: string;
  hashes: Record<string, string>;
  v: string;
};

type EncryptedAttachment = {
  bytes: Uint8Array<ArrayBuffer>;
  encryptedFile: Omit<MatrixEncryptedFile, "url">;
};

function copyBytes(bytes: Buffer): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy;
}

export async function encryptMatrixAttachment(
  bytes: Buffer,
): Promise<EncryptedAttachment> {
  const crypto = globalThis.crypto;
  try {
    const key = await crypto.subtle.generateKey(
      { name: "AES-CTR", length: 256 },
      true,
      ["encrypt", "decrypt"],
    );
    const iv = crypto.getRandomValues(new Uint8Array(16));
    const ciphertext = new Uint8Array(
      await crypto.subtle.encrypt(
        { name: "AES-CTR", counter: iv, length: 64 },
        key,
        copyBytes(bytes),
      ),
    );
    const digest = new Uint8Array(
      await crypto.subtle.digest("SHA-256", ciphertext),
    );
    const rawKey = new Uint8Array(await crypto.subtle.exportKey("raw", key));
    return {
      bytes: ciphertext,
      encryptedFile: {
        v: "v2",
        key: {
          kty: "oct",
          key_ops: ["encrypt", "decrypt"],
          alg: "A256CTR",
          k: encodeUnpaddedBase64Url(rawKey),
          ext: true,
        },
        iv: encodeUnpaddedBase64(iv),
        hashes: { sha256: encodeUnpaddedBase64(digest) },
      },
    };
  } catch (error) {
    throw new AppError(
      "MATRIX_FILE_ENCRYPTION_FAILED",
      "common:errors.internal",
      {
        cause: error,
      },
    );
  }
}

async function isRoomEncrypted(
  client: MatrixClient,
  roomId: string,
): Promise<boolean> {
  const crypto = client.getCrypto();
  if (crypto) return crypto.isEncryptionEnabledInRoom(roomId);
  return client.getRoom(roomId)?.hasEncryptionStateEvent() === true;
}

async function uploadEncrypted(
  client: MatrixClient,
  file: GatewayFile,
): Promise<MatrixEncryptedFile> {
  const attachment = await encryptMatrixAttachment(file.bytes);
  const uploaded = await client.uploadContent(attachment.bytes, {
    includeFilename: false,
    type: "application/octet-stream",
  });
  return { ...attachment.encryptedFile, url: uploaded.content_uri };
}

async function uploadPlain(
  client: MatrixClient,
  file: GatewayFile,
): Promise<string> {
  const uploaded = await client.uploadContent(copyBytes(file.bytes), {
    name: file.name,
    type: file.mimeType,
  });
  return uploaded.content_uri;
}

async function sendEncryptedMatrixFile(
  client: MatrixClient,
  roomId: string,
  file: GatewayFile,
  kind: MatrixFileKind,
  threadId?: string,
): Promise<void> {
  const encryptedFile = await uploadEncrypted(client, file);
  const info = { mimetype: file.mimeType, size: file.bytes.length };
  if (kind === "image") {
    const content: RoomMessageEventContent = {
      msgtype: MsgType.Image,
      body: file.name,
      filename: file.name,
      info,
      file: encryptedFile,
    };
    if (threadId !== undefined && threadId.length > 0) {
      await client.sendMessage(roomId, threadId, content);
      return;
    }
    await client.sendMessage(roomId, content);
    return;
  }
  const content: RoomMessageEventContent = {
    msgtype: MsgType.File,
    body: file.name,
    filename: file.name,
    info,
    file: encryptedFile,
  };
  if (threadId !== undefined && threadId.length > 0) {
    await client.sendMessage(roomId, threadId, content);
    return;
  }
  await client.sendMessage(roomId, content);
}

async function sendPlainMatrixFile(
  client: MatrixClient,
  roomId: string,
  file: GatewayFile,
  kind: MatrixFileKind,
  threadId?: string,
): Promise<void> {
  const url = await uploadPlain(client, file);
  const info = { mimetype: file.mimeType, size: file.bytes.length };
  if (kind === "image") {
    const content: RoomMessageEventContent = {
      msgtype: MsgType.Image,
      body: file.name,
      filename: file.name,
      info,
      url,
    };
    if (threadId !== undefined && threadId.length > 0) {
      await client.sendMessage(roomId, threadId, content);
      return;
    }
    await client.sendMessage(roomId, content);
    return;
  }
  const content: RoomMessageEventContent = {
    msgtype: MsgType.File,
    body: file.name,
    filename: file.name,
    info,
    url,
  };
  if (threadId !== undefined && threadId.length > 0) {
    await client.sendMessage(roomId, threadId, content);
    return;
  }
  await client.sendMessage(roomId, content);
}

export async function sendMatrixFile(
  client: MatrixClient,
  roomId: string,
  file: GatewayFile,
  kind: MatrixFileKind,
  threadId?: string,
): Promise<void> {
  const encrypted = await isRoomEncrypted(client, roomId);
  if (encrypted && !client.getCrypto()) {
    throw new AppError(
      "MATRIX_ENCRYPTION_UNAVAILABLE",
      "common:errors.internal",
      {
        cause: new Error(
          "Matrix crypto is not initialized for this encrypted room",
        ),
      },
    );
  }
  if (encrypted) {
    await sendEncryptedMatrixFile(client, roomId, file, kind, threadId);
    return;
  }
  await sendPlainMatrixFile(client, roomId, file, kind, threadId);
}
