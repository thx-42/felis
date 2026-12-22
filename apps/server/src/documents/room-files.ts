import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { mentionsSchema } from "@felis/shared";
import { and, desc, eq, gte, inArray, isNull, lt, or, sql } from "drizzle-orm";
import type { Logger } from "pino";
import { uploadPath } from "../chat/uploads.ts";
import type { Database } from "../db/database.ts";
import { channel, message, thread, upload } from "../db/schema.ts";
import { MAX_DOCUMENT_BYTES } from "../library/document-errors.ts";
import { publicRoom, settings } from "../library/intake-settings.ts";
import { extractText, readableMediaType } from "./extract.ts";
import { isBlankSource, isDamaged, keepText, skipSource } from "./intake.ts";

type Deps = { db: Database; dataDir: string };
const PAGE_SIZE = 30;

type Pair = { externalId: string; fileId: string };
type Cursor = { createdAt: Date; id: string };

/** One page of messages holding files, newest first, before the cursor. */
function postsPage(
  db: Database,
  id: string,
  room: string,
  since: Date,
  before?: Cursor,
) {
  const cursor = before
    ? or(
        lt(message.createdAt, before.createdAt),
        and(eq(message.createdAt, before.createdAt), lt(message.id, before.id)),
      )
    : undefined;
  return db
    .select({
      id: message.id,
      mentions: message.mentions,
      createdAt: message.createdAt,
    })
    .from(message)
    .innerJoin(thread, eq(thread.id, message.threadId))
    .innerJoin(channel, eq(channel.id, thread.channelId))
    .where(
      and(
        eq(channel.workspaceId, id),
        eq(channel.id, room),
        publicRoom,
        eq(thread.hidden, false),
        eq(thread.temporary, false),
        eq(message.hidden, false),
        isNull(message.runId),
        gte(message.createdAt, since),
        sql`json_array_length(${message.mentions}->'$.files')>0`,
        cursor,
      ),
    )
    .orderBy(desc(message.createdAt), desc(message.id))
    .limit(PAGE_SIZE)
    .all();
}

function knownIds(db: Database, id: string, origin: string): Set<string> {
  return new Set(
    db
      .all<{ external_id: string }>(
        sql`SELECT external_id FROM intake_source WHERE workspace_id=${id} AND origin=${origin}`,
      )
      .map((row) => row.external_id),
  );
}

function pairsOf(
  posts: { id: string; mentions: unknown }[],
  known: Set<string>,
  id: string,
  origin: string,
): Pair[] {
  return posts.flatMap((post) =>
    (mentionsSchema.safeParse(post.mentions).data?.files ?? []).flatMap(
      (fileId) => {
        const externalId = `${post.id}#${fileId}`;
        return known.has(externalId) || isBlankSource(id, origin, externalId)
          ? []
          : [{ externalId, fileId }];
      },
    ),
  );
}

/** The files sent in the chosen public room since it was chosen, not kept yet. */
function* waitingFiles(db: Database, id: string, room: string, since: Date) {
  const origin = `room:${room}`;
  const known = knownIds(db, id, origin);
  let before: Cursor | undefined;
  for (;;) {
    const posts = postsPage(db, id, room, since, before);
    const pairs = pairsOf(posts, known, id, origin);
    if (pairs.length) yield* filesFor(db, id, pairs);
    const last = posts.at(-1);
    if (!last || posts.length < PAGE_SIZE) return;
    before = { createdAt: last.createdAt, id: last.id };
  }
}
function filesFor(db: Database, id: string, pairs: Pair[]) {
  const fileIds = [...new Set(pairs.map((pair) => pair.fileId))];
  const rows = new Map(
    db
      .select()
      .from(upload)
      .where(and(eq(upload.workspaceId, id), inArray(upload.id, fileIds)))
      .all()
      .map((row) => [row.id, row]),
  );
  return pairs.flatMap(({ externalId, fileId }) => {
    const row = rows.get(fileId);
    return row ? [{ externalId, row }] : [];
  });
}

/** The file as it is on disk now; a restored or repaired file has another one. */
async function stampOf(path: string): Promise<string> {
  try {
    const { size, mtimeMs } = await stat(path);
    return `${size}:${mtimeMs}`;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return "missing";
    throw error;
  }
}

/**
 * The text of a room file, or null when it cannot be read. A damaged or
 * missing one is passed over until it changes, not read again every minute.
 */
async function readOnce(
  id: string,
  origin: string,
  dataDir: string,
  row: typeof upload.$inferSelect,
  logger?: Pick<Logger, "warn">,
): Promise<{ text: string; fingerprint: string } | null> {
  const path = uploadPath(dataDir, row);
  let attempt: string | undefined;
  let missing = false;
  try {
    const stamp = await stampOf(path);
    missing = stamp === "missing";
    attempt = `${row.id}@${stamp}`;
    if (isBlankSource(id, origin, attempt)) return null;
    const bytes = await readFile(path);
    const { mediaType, name } = row;
    const extracted = await extractText({ bytes, mediaType, name });
    if (!extracted) return null;
    const fingerprint = createHash("sha256").update(bytes).digest("hex");
    return { text: extracted.text, fingerprint };
  } catch (error) {
    if (attempt && (missing || isDamaged(error)))
      skipSource(id, origin, attempt);
    logger?.warn(
      {
        workspaceId: id,
        fileId: row.id,
        error: error instanceof Error ? error.name : "unknown",
      },
      "room file could not be read",
    );
    return null;
  }
}

/**
 * Keeps the readable files attached in the chosen public room, as sources of
 * the workspace's feed (D-322). Each leaves with its message.
 */
export async function collectRoomFiles(
  { db, dataDir }: Deps,
  id: string,
  logger?: Pick<Logger, "warn">,
) {
  const config = settings(db, id);
  const room = config?.config.roomId;
  if (!config || !room || config.config.paused) return;
  let remaining = PAGE_SIZE;
  for (const { externalId, row } of waitingFiles(
    db,
    id,
    room,
    config.enabledAt,
  )) {
    if (
      row.size > MAX_DOCUMENT_BYTES ||
      !readableMediaType(row.mediaType, row.name)
    )
      continue;
    const read = await readOnce(id, `room:${room}`, dataDir, row, logger);
    if (settings(db, id)?.config.roomId !== room) return;
    if (!read) continue;
    keepText(
      db,
      id,
      `room:${room}`,
      externalId,
      row.name,
      read.text,
      read.fingerprint,
    );
    if (--remaining === 0) return;
  }
}
