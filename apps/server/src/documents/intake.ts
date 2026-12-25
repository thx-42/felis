import { createHash } from "node:crypto";
import { and, eq, gte, isNull, sql } from "drizzle-orm";
import type { Logger } from "pino";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { intakeSource } from "../db/intake.ts";
import { channel, documentText, message, thread } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { MAX_DOCUMENT_BYTES } from "../library/document-errors.ts";
import { publicRoom, settings } from "../library/intake-settings.ts";
import type { Mail } from "../proactive/imap.ts";
import { extractText, readableMediaType } from "./extract.ts";

/**
 * Sources read since the start that hold no text or are damaged: nothing is kept of them, so
 * without this they would be read again at each turn, ahead of the others.
 */
const blankSources = new Set<string>();
const sourceKey = (id: string, origin: string, externalId: string) =>
  JSON.stringify([id, origin, externalId]);

export function isBlankSource(id: string, origin: string, externalId: string) {
  return blankSources.has(sourceKey(id, origin, externalId));
}

/** The error of a file whose content is damaged: reading it again is useless. */
export function isDamaged(error: unknown): boolean {
  return error instanceof AppError && error.code === "DOCUMENT_UNREADABLE";
}

/** Passes over a source that holds nothing readable, until the next start. */
export function skipSource(id: string, origin: string, externalId: string) {
  blankSources.add(sourceKey(id, origin, externalId));
}

export function keepText(
  db: Database,
  id: string,
  origin: string,
  externalId: string,
  label: string,
  text: string,
  fingerprint?: string,
) {
  if (!text.trim()) {
    skipSource(id, origin, externalId);
    return;
  }
  const hash = fingerprint ?? createHash("sha256").update(text).digest("hex");
  const path = `sources/${newId()}/${label.replaceAll(/[\\/\p{Cc}]/gu, "_").slice(0, 120)}`;
  const createdAt = new Date();
  db.transaction(() => {
    const saved = db
      .insert(intakeSource)
      .values({
        workspaceId: id,
        origin,
        externalId,
        path,
        label,
        fingerprint: hash,
        createdAt,
      })
      .onConflictDoNothing()
      .run();
    if (!saved.changes) return;
    db.insert(documentText)
      .values({
        libraryKey: `feed:${id}`,
        path,
        status: "pending",
        stage: "queued",
        text,
        fingerprint: hash,
        addedAt: createdAt,
      })
      .run();
  });
}

export function collectRoom(db: Database, id: string) {
  const row = settings(db, id);
  if (!row?.config.roomId || row.config.paused) return;
  const room = row.config.roomId;
  const rows = db
    .select({
      id: message.id,
      body: message.bodyMd,
      date: message.createdAt,
      name: channel.name,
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
        gte(message.createdAt, row.enabledAt),
        sql`length(trim(${message.bodyMd}))>0 AND NOT EXISTS (SELECT 1 FROM intake_source s WHERE s.workspace_id=${id} AND s.origin=${`room:${room}`} AND s.external_id=${message.id})`,
      ),
    )
    .orderBy(message.createdAt)
    .limit(30)
    .all();
  for (const item of rows)
    keepText(
      db,
      id,
      `room:${room}`,
      item.id,
      item.name ?? room,
      `${item.date.toISOString()}\n${item.body}`,
    );
}

/**
 * A damaged attachment never becomes readable: it is passed over, where any
 * other failure is thrown so that the mail is tried again.
 */
async function extractAttachment(
  file: Parameters<typeof extractText>[0],
  onUnreadable: () => void,
) {
  try {
    return await extractText(file);
  } catch (error) {
    if (!isDamaged(error)) throw error;
    onUnreadable();
    return null;
  }
}

export async function collectMail(
  db: Database,
  id: string,
  sensorId: string,
  mails: Mail[],
  logger?: Pick<Logger, "warn">,
) {
  const cfg = settings(db, id)?.config;
  if (!cfg || cfg.sensorId !== sensorId || cfg.mail === "off" || cfg.paused)
    return;
  const origin = `mail:${sensorId}`;
  for (const mail of mails) {
    const parts = mail.attachments.filter(
      (a) =>
        a.size <= MAX_DOCUMENT_BYTES &&
        readableMediaType(a.contentType, a.filename),
    );
    if (
      cfg.mail === "important" &&
      !parts.length &&
      !/(?<!\p{L})(invoice|facture|devis|contrat|échéance|paiement|acuerdo|rechnung|contract|payment)(s|en)?(?!\p{L})|請求|发票/iu.test(
        mail.subject,
      )
    )
      continue;
    const body = [
      mail.from,
      mail.subject,
      mail.date,
      mail.text.split(/^>/m)[0],
    ].join("\n");
    const key =
      mail.messageId ?? createHash("sha256").update(body).digest("hex");
    keepText(db, id, origin, key, mail.subject, body);
    for (const [index, part] of parts.entries()) {
      const externalId = JSON.stringify([key, index]);
      if (known(db, id, origin, externalId)) continue;
      const bytes = await part.read?.();
      if (!bytes || bytes.length > MAX_DOCUMENT_BYTES) continue;
      const extracted = await extractAttachment(
        { bytes, mediaType: part.contentType, name: part.filename },
        () => logger?.warn({ sensorId }, "mail attachment is unreadable"),
      );
      const current = settings(db, id)?.config;
      if (
        !current ||
        current.paused ||
        current.sensorId !== sensorId ||
        current.mail === "off"
      )
        return;
      if (extracted)
        keepText(
          db,
          id,
          origin,
          externalId,
          part.filename,
          extracted.text,
          createHash("sha256").update(bytes).digest("hex"),
        );
    }
  }
}

export async function ingestMail(
  deps: { db: Database; logger: Pick<Logger, "warn"> },
  row: { workspaceId: string; id: string },
  mails: Mail[],
) {
  let failure: { error: unknown } | undefined;
  for (const mail of mails) {
    try {
      await collectMail(deps.db, row.workspaceId, row.id, [mail], deps.logger);
    } catch (error) {
      failure ??= { error };
      deps.logger.warn(
        {
          sensorId: row.id,
          error: error instanceof Error ? error.name : "unknown",
        },
        "mail intake failed",
      );
    }
  }
  // A failed mail stays unread: keeping its external id absent from
  // intake_source resumes it (or only its missing piece) on the next try.
  if (failure) throw failure.error;
}

function known(db: Database, id: string, origin: string, externalId: string) {
  return !!db
    .select({ path: intakeSource.path })
    .from(intakeSource)
    .where(
      and(
        eq(intakeSource.workspaceId, id),
        eq(intakeSource.origin, origin),
        eq(intakeSource.externalId, externalId),
      ),
    )
    .get();
}
