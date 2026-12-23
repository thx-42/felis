import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Upload } from "@felis/shared";
import { and, desc, eq, inArray, like } from "drizzle-orm";
import { fileTypeFromBuffer } from "file-type";
import { requireMember } from "../api/session.ts";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { upload } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { readsFile, rightsOf, threadPlace } from "./access.ts";
import { threadMember } from "./threads.ts";

type Row = typeof upload.$inferSelect;

/** Where a file's bytes live. */
export function uploadPath(
  dataDir: string,
  row: Pick<Row, "workspaceId" | "id">,
): string {
  return join(dataDir, "workspaces", row.workspaceId, "files", row.id);
}

function summary(row: Row): Upload {
  return {
    id: row.id,
    name: row.name,
    mediaType: row.mediaType,
    size: row.size,
    createdAt: row.createdAt.toISOString(),
  };
}

const decoder = new TextDecoder("utf-8", { fatal: true });

function isText(bytes: Uint8Array): boolean {
  try {
    decoder.decode(bytes);
    return true;
  } catch {
    return false;
  }
}

/** The bytes decide: a declared type is only trusted for plain text. */
export async function mediaTypeOf(bytes: Uint8Array, declared: string) {
  const detected = await fileTypeFromBuffer(bytes);
  if (detected) return detected.mime;
  if (!isText(bytes)) return "application/octet-stream";
  const plain = declared.split(";")[0]?.trim().toLowerCase() ?? "";
  return /^(text\/[a-z0-9.+-]+|application\/(json|xml|yaml))$/.test(plain)
    ? plain
    : "text/plain";
}

function cleanName(raw: string): string {
  const name = raw
    .replace(/[\\/]/g, "_")
    .replace(/\p{Cc}/gu, "_")
    .trim()
    .slice(0, 255);
  if (!name) {
    throw new AppError("INVALID_REQUEST", "chat:errors.fileNoName");
  }
  return name;
}

/** Keeps a file sent in a thread, for the agents and for # (T11). */
export async function saveUpload(
  db: Database,
  dataDir: string,
  input: {
    userId: string;
    threadId: string;
    name: string;
    contentType: string;
    bytes: Uint8Array;
  },
): Promise<Upload> {
  const sender = threadMember(db, input.userId, input.threadId);
  return storeUpload(db, dataDir, sender, input);
}

export async function storeUpload(
  db: Database,
  dataDir: string,
  sender: { id: string; workspaceId: string },
  input: {
    threadId: string;
    name: string;
    contentType: string;
    bytes: Uint8Array;
  },
): Promise<Upload> {
  const room = threadPlace(db, input.threadId)?.channel;
  if (room && !rightsOf(db, room, sender.id).upload) {
    throw new AppError("ROOM_FORBIDDEN", "chat:errors.roomNoFiles");
  }
  // A file outlives its thread: a temporary one takes none.
  if (threadPlace(db, input.threadId)?.thread.temporary) {
    throw new AppError("MENTION_INVALID", "chat:errors.temporaryThreadFile");
  }
  const row: Row = {
    id: newId(),
    workspaceId: sender.workspaceId,
    threadId: input.threadId,
    memberId: sender.id,
    name: cleanName(input.name),
    mediaType: await mediaTypeOf(input.bytes, input.contentType),
    size: input.bytes.byteLength,
    createdAt: new Date(),
  };
  const path = uploadPath(dataDir, row);
  await mkdir(join(path, ".."), { recursive: true });
  await writeFile(path, input.bytes);
  db.insert(upload).values(row).run();
  return summary(row);
}

const listMax = 50;
const pageSize = 200;

/** The workspace's files, latest first, filtered by name for #. */
export function listUploads(
  db: Database,
  userId: string,
  workspaceId: string,
  query = "",
): Upload[] {
  const reader = requireMember(db, userId, workspaceId);
  const filter = query.trim()
    ? and(
        eq(upload.workspaceId, workspaceId),
        like(upload.name, `%${query.trim().replace(/[%_]/g, "")}%`),
      )
    : eq(upload.workspaceId, workspaceId);
  const found: Row[] = [];
  // The files the reader may not open do not count among those shown.
  for (let offset = 0; found.length < listMax; offset += pageSize) {
    const page = db
      .select()
      .from(upload)
      .where(filter)
      .orderBy(desc(upload.createdAt), desc(upload.id))
      .limit(pageSize)
      .offset(offset)
      .all();
    found.push(...page.filter((row) => readsFile(db, row, reader.id)));
    if (page.length < pageSize) break;
  }
  return found.slice(0, listMax).map(summary);
}

/** One file's bytes, for a member of its workspace. */
export async function readUpload(
  db: Database,
  dataDir: string,
  input: { userId: string; id: string },
): Promise<{ file: Upload; bytes: Buffer }> {
  const row = db.select().from(upload).where(eq(upload.id, input.id)).get();
  if (!row) throw new AppError("NOT_FOUND", "chat:errors.fileNotFound");
  const reader = requireMember(db, input.userId, row.workspaceId);
  if (!readsFile(db, row, reader.id)) {
    throw new AppError("NOT_FOUND", "chat:errors.fileNotFound");
  }
  return {
    file: summary(row),
    bytes: await readFile(uploadPath(dataDir, row)),
  };
}

/** Checks that the author may read every file they name (D-048). */
export function checkUploads(
  db: Database,
  author: { id: string; workspaceId: string },
  ids: string[],
): void {
  const { workspaceId } = author;
  const unique = [...new Set(ids)];
  if (unique.length === 0) return;
  const found = db
    .select({ threadId: upload.threadId })
    .from(upload)
    .where(and(eq(upload.workspaceId, workspaceId), inArray(upload.id, unique)))
    .all()
    .filter((row) => readsFile(db, row, author.id));
  if (found.length !== unique.length) {
    throw new AppError("MENTION_INVALID", "chat:errors.fileMentionInvalid");
  }
}

/** Rows of the named files, for the agent's prompt. */
export function uploadRows(db: Database, ids: string[]): Row[] {
  if (ids.length === 0) return [];
  return db.select().from(upload).where(inArray(upload.id, ids)).all();
}
