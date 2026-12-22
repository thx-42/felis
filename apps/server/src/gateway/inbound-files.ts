import { type Locale, uploadMaxBytes } from "@felis/shared";
import { storeUpload } from "../chat/uploads.ts";
import { translate } from "../i18n/i18n.ts";
import type { GatewayDispatchDeps } from "./dispatch.ts";
import { sendTo } from "./send.ts";
import type {
  GatewayAdapter,
  GatewayInboundFile,
  GatewayTarget,
} from "./types.ts";

/** At most this many files of one message are kept. */
const maxFiles = 10;

type Sender = { memberId: string; workspaceId: string; threadId: string };

async function keepOne(
  deps: GatewayDispatchDeps,
  sender: Sender,
  file: GatewayInboundFile,
): Promise<string | undefined> {
  if (file.size !== undefined && file.size > uploadMaxBytes) {
    deps.logger.warn(
      { name: file.name, size: file.size, threadId: sender.threadId },
      "Gateway file too large, not kept",
    );
    return undefined;
  }
  try {
    const bytes = await file.download();
    if (bytes.byteLength > uploadMaxBytes) {
      deps.logger.warn(
        { name: file.name, size: bytes.byteLength },
        "Gateway file too large, not kept",
      );
      return undefined;
    }
    const stored = await storeUpload(
      deps.db,
      deps.dataDir,
      { id: sender.memberId, workspaceId: sender.workspaceId },
      {
        threadId: sender.threadId,
        name: file.name,
        contentType: file.mimeType ?? "application/octet-stream",
        bytes,
      },
    );
    return stored.id;
  } catch (error) {
    deps.logger.error(
      { err: error, name: file.name, threadId: sender.threadId },
      "could not keep a file sent through the Gateway",
    );
    return undefined;
  }
}

/**
 * Files sent from a messaging app become uploads of the conversation, like a
 * file sent in felis: the agent sees them, and keeps them in a library only
 * if it judges them worth it (D-359). A file that cannot be fetched is logged
 * and named in `lost`; the message still goes through.
 */
export async function storeInboundFiles(
  deps: GatewayDispatchDeps,
  sender: Sender,
  files: readonly GatewayInboundFile[],
): Promise<{ ids: string[]; lost: string[] }> {
  const ids: string[] = [];
  const lost = files.slice(maxFiles).map((file) => file.name);
  for (const file of files.slice(0, maxFiles)) {
    const id = await keepOne(deps, sender, file);
    if (id === undefined) lost.push(file.name);
    else ids.push(id);
  }
  return { ids, lost };
}

/** Tells the sender which files never arrived, instead of staying silent. */
export async function reportLostFiles(
  deps: GatewayDispatchDeps,
  adapter: GatewayAdapter,
  target: GatewayTarget,
  lost: readonly string[],
  locale: Locale,
): Promise<void> {
  if (lost.length === 0) return;
  const body = translate(locale, "gateway:files.notReceived", {
    names: lost.join(", "),
    limit: maxFiles,
  });
  try {
    await sendTo(adapter, target, body);
  } catch (error) {
    deps.logger.warn(
      { err: error, chatId: target.externalChatId },
      "Gateway lost files notice failed",
    );
  }
}
