import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";
// Only read inside references(): the cycle with schema.ts is harmless.
import { thread, workspace } from "./schema.ts";

/** A file sent in a conversation; its bytes live in data/workspaces/<ws>/files. */
export const upload = sqliteTable(
  "upload",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    threadId: text("thread_id").references(() => thread.id, {
      onDelete: "set null",
    }),
    memberId: text("member_id").notNull(),
    name: text("name").notNull(),
    mediaType: text("media_type").notNull(),
    size: integer("size").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [index("upload_workspace_index").on(t.workspaceId, t.createdAt)],
);

/**
 * The text read from a file of a library (PDF text, OCR, docx), kept out of
 * its companion note, which it would weigh down. `library_key` is the
 * library's index key: a workspace's id, or `agent:<id>` (D-290).
 */
export const documentText = sqliteTable(
  "document_text",
  {
    libraryKey: text("library_key").notNull(),
    /** The file's path in the library, under `documents/`. */
    path: text("path").notNull(),
    status: text("status", {
      enum: ["pending", "waiting", "unclassified", "read", "failed"],
    }).notNull(),
    text: text("text"),
    method: text("method", { enum: ["pdf-text", "ocr", "docx", "plain"] }),
    pages: integer("pages").notNull().default(0),
    addedAt: integer("added_at", { mode: "timestamp_ms" }).notNull(),
    readAt: integer("read_at", { mode: "timestamp_ms" }),
  },
  (t) => [
    primaryKey({ columns: [t.libraryKey, t.path] }),
    index("document_text_status").on(t.status),
  ],
);

/** When a workspace's new files are classified; no row means at once. */
export const documentIngestion = sqliteTable("document_ingestion", {
  workspaceId: text("workspace_id")
    .primaryKey()
    .references(() => workspace.id, { onDelete: "cascade" }),
  mode: text("mode", { enum: ["auto", "batch", "manual"] }).notNull(),
});
