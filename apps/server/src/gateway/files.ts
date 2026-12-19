import { basename } from "node:path";
import { type Locale, uploadMaxBytes } from "@felis/shared";
import type { Dispatcher } from "undici";
import { z } from "zod";
import { rightsOf, threadPlace } from "../chat/access.ts";
import { mediaTypeOf, storeUpload } from "../chat/uploads.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import type { ExecuteDeps, Job } from "../runs/execute.ts";
import { plain } from "../runs/tool-outcome.ts";
import { chatOfThread } from "./conversation.ts";
import type { GatewayDispatchDeps } from "./dispatch.ts";
import { fetchGatewayFile } from "./fetch-file.ts";
import { requireConnection } from "./runtime-base.ts";
import { sendToChat } from "./send.ts";
import type { GatewayFile, GatewayTurnJob } from "./types.ts";

const optionalName = z.string().min(1).max(255).optional();

export const fileInputNoComputer = z.strictObject({
  url: z.string().min(1).max(2048).optional(),
  content: z.string().min(1).max(uploadMaxBytes).optional(),
  name: optionalName,
});

export const fileInput = z.strictObject({
  path: z.string().min(1).max(4096).optional(),
  url: z.string().min(1).max(2048).optional(),
  content: z.string().min(1).max(uploadMaxBytes).optional(),
  name: optionalName,
});

export type FileAction = "computer.send" | "web.fetch" | "message.post";

export function fileAction(input: unknown): FileAction {
  const value = fileInput.safeParse(input);
  if (value.success && value.data.path !== undefined) return "computer.send";
  if (value.success && value.data.url !== undefined) return "web.fetch";
  return "message.post";
}

export function fileSummary(input: unknown, locale: Locale): string {
  const value = fileInput.safeParse(input);
  if (!value.success) return translate(locale, "gateway:files.unavailable");
  const target = value.data.path ?? value.data.url ?? value.data.name;
  return target
    ? translate(locale, "gateway:files.summary", { path: target })
    : translate(locale, "gateway:files.unavailable");
}

function cleanName(raw: string): string {
  return basename(raw)
    .replace(/[\r\n\\]/g, "_")
    .slice(0, 255);
}

type ResolvedSource =
  | { ok: true; bytes: Buffer; name: string; declaredType: string }
  | { ok: false; key: "gateway:files.unavailable" | "gateway:files.tooLarge" };

async function readSource(
  deps: Pick<ExecuteDeps, "computers">,
  job: Job,
  input: z.infer<typeof fileInput>,
  dispatcher?: Dispatcher,
): Promise<ResolvedSource> {
  if (input.path !== undefined) {
    if (!deps.computers) return { ok: false, key: "gateway:files.unavailable" };
    const read = await deps.computers.readFile(job.agentMemberId, {
      path: input.path,
      maxBytes: uploadMaxBytes,
      encoding: "base64",
    });
    if (read.truncated) return { ok: false, key: "gateway:files.tooLarge" };
    return {
      ok: true,
      bytes: Buffer.from(z.base64().parse(read.content), "base64"),
      name: cleanName(input.name ?? input.path),
      declaredType: "",
    };
  }
  if (input.url !== undefined) {
    try {
      const fetched = await fetchGatewayFile(input.url, dispatcher);
      return {
        ok: true,
        bytes: fetched.bytes,
        name: cleanName(input.name ?? fetched.name),
        declaredType: fetched.contentType,
      };
    } catch (error) {
      const tooLarge =
        error instanceof AppError && error.code === "GATEWAY_FILE_TOO_LARGE";
      return {
        ok: false,
        key: tooLarge ? "gateway:files.tooLarge" : "gateway:files.unavailable",
      };
    }
  }
  if (input.content !== undefined) {
    const bytes = Buffer.from(input.content, "utf8");
    if (bytes.length > uploadMaxBytes) {
      return { ok: false, key: "gateway:files.tooLarge" };
    }
    return {
      ok: true,
      bytes,
      name: cleanName(input.name ?? "file.txt"),
      declaredType: "text/plain",
    };
  }
  return { ok: false, key: "gateway:files.unavailable" };
}

export async function sendComputerFile(
  deps: Pick<ExecuteDeps, "db" | "computers" | "registry" | "sendGatewayFile">,
  job: Job,
  raw: unknown,
  locale: Locale,
  dispatcher?: Dispatcher,
) {
  const parsed = fileInput.parse(raw);
  if (!deps.sendGatewayFile || !chatOfThread(deps.db, job.threadId)) {
    return plain(translate(locale, "gateway:files.unavailable"), true);
  }
  const source = await readSource(deps, job, parsed, dispatcher);
  if (!source.ok) return plain(translate(locale, source.key), true);
  const { bytes, name, declaredType } = source;
  const content = bytes.toString("utf8");
  if (
    !name ||
    !bytes.length ||
    deps.registry.mask(content) !== content ||
    deps.registry.mask(name) !== name
  ) {
    return plain(translate(locale, "gateway:files.unavailable"), true);
  }
  const mimeType = await mediaTypeOf(bytes, declaredType);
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
