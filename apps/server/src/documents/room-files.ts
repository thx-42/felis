import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { mentionsSchema } from "@felis/shared";
import { and, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { uploadPath } from "../chat/uploads.ts";
import type { Database } from "../db/database.ts";
import { channel, message, thread, upload } from "../db/schema.ts";
import { MAX_DOCUMENT_BYTES } from "../library/document-errors.ts";
import { publicRoom, settings } from "../library/intake-settings.ts";
import { extractText, readableMediaType } from "./extract.ts";
import { keepText } from "./intake.ts";

type Deps = { db: Database; dataDir: string };

/** The files sent in the chosen public room since it was chosen, not kept yet. */
function waitingFiles(db: Database, id: string, room: string, since: Date) {
  const origin = `room:${room}`;
  const posts = db
    .select({ id: message.id, mentions: message.mentions })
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
      ),
    )
    // Newest first: an unreadable file left behind never blocks the next ones.
    .orderBy(desc(message.createdAt))
    .limit(30)
    .all();
  const pairs = posts.flatMap((post) =>
    (mentionsSchema.safeParse(post.mentions).data?.files ?? []).map(
      (fileId) => ({
        externalId: `${post.id}#${fileId}`,
        fileId,
      }),
    ),
  );
  if (!pairs.length) return [];
  const known = new Set(
    db
      .all<{ external_id: string }>(
        sql`SELECT external_id FROM intake_source WHERE workspace_id=${id} AND origin=${origin}`,
      )
      .map((row) => row.external_id),
  );
  const rows = new Map(
    db
      .select()
      .from(upload)
      .where(
        and(
          eq(upload.workspaceId, id),
          inArray(
            upload.id,
            pairs.map((p) => p.fileId),
          ),
        ),
      )
      .all()
      .map((row) => [row.id, row]),
  );
  return pairs.flatMap(({ externalId, fileId }) => {
    const row = rows.get(fileId);
    return row && !known.has(externalId) ? [{ externalId, row }] : [];
  });
}

/**
 * Keeps the readable files attached in the chosen public room, as sources of
 * the workspace's feed (D-322). Each leaves with its message.
 */
export async function collectRoomFiles({ db, dataDir }: Deps, id: string) {
  const config = settings(db, id);
  const room = config?.config.roomId;
  if (!config || !room || config.config.paused) return;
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
    // A file whose bytes are gone has nothing to read: it is passed over.
    const bytes = await readFile(uploadPath(dataDir, row)).catch(() => null);
    if (!bytes) continue;
    const extracted = await extractText({
      bytes,
      mediaType: row.mediaType,
      name: row.name,
    });
    if (settings(db, id)?.config.roomId !== room) return;
    if (extracted)
      keepText(
        db,
        id,
        `room:${room}`,
        externalId,
        row.name,
        extracted.text,
        createHash("sha256").update(bytes).digest("hex"),
      );
  }
}
