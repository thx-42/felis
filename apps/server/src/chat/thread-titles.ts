import { type Locale, oneLine } from "@felis/shared";
import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { message, thread } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { threadPlace } from "./access.ts";

const titleMax = 60;

export function titleOf(body: string, locale: Locale): string {
  // No final punctuation: the title is read inside other sentences.
  const line = oneLine(body).replace(/[.…:;,]+$/, "");
  if (line === "") return translate(locale, "chat:threads.untitled");
  return line.length > titleMax ? `${line.slice(0, titleMax - 1)}…` : line;
}

/** The number in a title made from this template, or 0. */
function numberOf(title: string, prefix: string, suffix: string): number {
  if (!title.startsWith(prefix) || !title.endsWith(suffix)) return 0;
  const middle = title.slice(prefix.length, title.length - suffix.length);
  return /^\d{1,9}$/.test(middle) ? Number(middle) : 0;
}

/**
 * A session opened without a name takes it from the first words said in it.
 */
export function nameFromFirstWords(
  db: Database,
  threadId: string,
  body: string,
): void {
  const place = threadPlace(db, threadId);
  if (!place || place.thread.isMain) return;
  const said = db
    .select({ id: message.id })
    .from(message)
    .where(eq(message.threadId, threadId))
    .get();
  const locale = workspaceLocale(db, place.channel.workspaceId);
  const [prefix = "", suffix = ""] = translate(
    locale,
    "chat:threads.newThreadTitle",
    { number: "\u0000" },
  ).split("\u0000");
  if (said || numberOf(place.thread.title, prefix, suffix) === 0) return;
  db.update(thread)
    .set({ title: titleOf(body, locale) })
    .where(eq(thread.id, threadId))
    .run();
}

/** "New session N", after the highest number of the channel. */
export function nextTitle(db: Database, threadId: string): string {
  const place = threadPlace(db, threadId);
  const locale = workspaceLocale(db, place?.channel.workspaceId ?? "");
  const marker = "\u0000";
  const template = translate(locale, "chat:threads.newThreadTitle", {
    number: marker,
  });
  const [prefix = "", suffix = ""] = template.split(marker);
  const titles = db
    .select({ title: thread.title })
    .from(thread)
    .where(eq(thread.channelId, place?.channel.id ?? ""))
    .all();
  const highest = titles.reduce(
    (max, row) => Math.max(max, numberOf(row.title, prefix, suffix)),
    0,
  );
  return translate(locale, "chat:threads.newThreadTitle", {
    number: highest + 1,
  });
}
