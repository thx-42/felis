import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import {
  type GatewayAttachment,
  INLINE_FILE_PREFIX,
  safeAttachmentName,
  uploadMaxBytes,
} from "@felis/shared";
import { logger } from "./log.ts";

const run = promisify(execFile);

export class ImessageFileError extends Error {
  name = "ImessageFileError";
}

export type BridgeFile = {
  name: string;
  mimeType: string;
  bytes: Buffer;
};

export type Runner = (
  file: string,
  args: readonly string[],
) => Promise<unknown>;

const defaultRun: Runner = (file, args) =>
  run(file, [...args], { timeout: 30_000, maxBuffer: 4 * 1024 * 1024 });

const sendFileScript =
  'on run argv\n  set targetId to item 1 of argv as text\n  set filePath to item 2 of argv as text\n  tell application "Messages"\n    set targetService to first service whose service type = iMessage\n    set targetBuddy to buddy targetId of targetService\n    set targetFile to POSIX file filePath\n    send targetFile to targetBuddy\n  end tell\nend run';

/** Reads a file the server queued inline in the authenticated outbox. */
export function decodeInlineFile(
  attachment: GatewayAttachment,
): BridgeFile | undefined {
  if (!attachment.url.startsWith(INLINE_FILE_PREFIX)) return undefined;
  const payload = attachment.url.slice(INLINE_FILE_PREFIX.length);
  if (!payload || payload.length > Math.ceil(uploadMaxBytes / 3) * 4) {
    throw new ImessageFileError("invalid inline attachment size");
  }
  const bytes = Buffer.from(payload, "base64");
  if (bytes.length > uploadMaxBytes || bytes.toString("base64") !== payload) {
    throw new ImessageFileError("invalid inline attachment");
  }
  return {
    name: safeAttachmentName(attachment.name ?? "attachment"),
    mimeType: attachment.mimeType?.trim() || "application/octet-stream",
    bytes,
  };
}

/** Writes the bytes to a private temp file, sends it with Messages, then cleans up. */
export async function sendImessageFile(
  recipient: string,
  file: BridgeFile,
  runner: Runner = defaultRun,
): Promise<void> {
  const target = recipient.trim();
  if (target === "" || target.startsWith("-")) {
    throw new ImessageFileError("recipient is required");
  }
  const directory = await mkdtemp(join(tmpdir(), "felis-imessage-file-"));
  const path = join(directory, safeAttachmentName(file.name));
  try {
    await writeFile(path, file.bytes, { flag: "wx", mode: 0o600 });
    await runner("osascript", ["-e", sendFileScript, "--", target, path]);
  } finally {
    await rm(directory, { recursive: true, force: true }).catch(
      (error: unknown) => {
        logger.warn({ err: error }, "iMessage attachment cleanup failed");
      },
    );
  }
}
