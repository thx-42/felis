import { basename } from "node:path";
import { type Locale, uploadMaxBytes } from "@felis/shared";
import { z } from "zod";
import { rightsOf, threadPlace } from "../chat/access.ts";
import { mediaTypeOf, storeUpload } from "../chat/uploads.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import type { ExecuteDeps, Job } from "../runs/execute.ts";
import { plain } from "../runs/tool-outcome.ts";
import { chatOfThread } from "./conversation.ts";
import type { GatewayDispatchDeps } from "./dispatch.ts";
import { requireConnection } from "./runtime-base.ts";
import { sendToChat } from "./send.ts";
import type { GatewayFile, GatewayTurnJob } from "./types.ts";

export const fileInput = z.strictObject({ path: z.string().min(1).max(4096) });

export function fileSummary(input: unknown, locale: Locale): string {
  const value = fileInput.safeParse(input);
  return value.success
    ? translate(locale, "gateway:files.summary", { path: value.data.path })
    : translate(locale, "gateway:files.unavailable");
}

export async function sendComputerFile(
  deps: Pick<ExecuteDeps, "db" | "computers" | "registry" | "sendGatewayFile">,
  job: Job,
  raw: unknown,
  locale: Locale,
) {
  const { path } = fileInput.parse(raw);
  if (
    !deps.computers ||
    !deps.sendGatewayFile ||
    !chatOfThread(deps.db, job.threadId)
  )
    return plain(translate(locale, "gateway:files.unavailable"), true);
  const read = await deps.computers.readFile(job.agentMemberId, {
    path,
    maxBytes: uploadMaxBytes,
    encoding: "base64",
  });
  if (read.truncated)
    return plain(translate(locale, "gateway:files.tooLarge"), true);
  const bytes = Buffer.from(z.base64().parse(read.content), "base64");
  const name = basename(path)
    .replace(/[\r\n\\]/g, "_")
    .slice(0, 255);
  const content = bytes.toString("utf8");
  if (
    !name ||
    !bytes.length ||
    deps.registry.mask(content) !== content ||
    deps.registry.mask(name) !== name
  )
    return plain(translate(locale, "gateway:files.unavailable"), true);
  const mimeType = await mediaTypeOf(bytes, "");
  await deps.sendGatewayFile(job, { name, mimeType, bytes });
  return plain(translate(locale, "gateway:files.sent", { name }));
}

/** The model chooses a file, never a recipient or a server-side path. */
export async function deliverFile(
  deps: GatewayDispatchDeps,
  job: GatewayTurnJob,
  file: GatewayFile,
) {
  const { db } = deps;
  const chat = chatOfThread(db, job.threadId);
  const place = threadPlace(db, job.threadId);
  if (
    !chat ||
    !place ||
    place.channel.workspaceId !== job.workspaceId ||
    !rightsOf(db, place.channel, job.agentMemberId).upload
  )
    throw new AppError("ROOM_FORBIDDEN", "chat:errors.roomNoFiles");
  const connection = requireConnection(db, chat.connectionId);
  const adapter = deps.adapterFor(connection.id);
  if (
    !adapter ||
    connection.paused ||
    connection.workspaceId !== job.workspaceId
  )
    throw new AppError("GATEWAY_NOT_STARTED", "gateway:files.unavailable");
  if (adapter.sendFile) return adapter.sendFile(chat, file);
  const stored = await storeUpload(
    db,
    deps.dataDir,
    { id: job.agentMemberId, workspaceId: job.workspaceId },
    {
      threadId: job.threadId,
      name: file.name,
      contentType: file.mimeType,
      bytes: file.bytes,
    },
  );
  await sendToChat(
    adapter,
    chat,
    `${stored.name}\n${deps.origin}/api/files/${stored.id}`,
  );
}
