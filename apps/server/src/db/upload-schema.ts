import {
  documentProblems,
  documentReadMethods,
  documentStages,
} from "@felis/shared";
import {
  foreignKey,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";
// Only read inside references(): the cycle with schema.ts is harmless.
import { card, cardFact, personQuestion } from "./people-schema.ts";
import { member, thread, workspace } from "./schema.ts";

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
    fingerprint: text("fingerprint"),
    revision: integer("revision").notNull().default(0),
    status: text("status", {
      enum: ["pending", "waiting", "unclassified", "read", "failed"],
    }).notNull(),
    text: text("text"),
    method: text("method", { enum: documentReadMethods }),
    pages: integer("pages").notNull().default(0),
    /** Where its reading is (D-305). */
    stage: text("stage", { enum: documentStages }).notNull().default("queued"),
    problem: text("problem", { enum: documentProblems }),
    addedAt: integer("added_at", { mode: "timestamp_ms" }).notNull(),
    readAt: integer("read_at", { mode: "timestamp_ms" }),
  },
  (t) => [
    primaryKey({ columns: [t.libraryKey, t.path] }),
    index("document_fingerprint").on(t.libraryKey, t.fingerprint),
    index("document_text_status").on(t.status),
  ],
);

export const documentEntities = sqliteTable(
  "document_entities",
  {
    libraryKey: text("library_key").notNull(),
    path: text("path").notNull(),
    entities: text("entities", { mode: "json" }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.libraryKey, t.path] }),
    foreignKey({
      columns: [t.libraryKey, t.path],
      foreignColumns: [documentText.libraryKey, documentText.path],
    }).onDelete("cascade"),
  ],
);

export const cardEntities = sqliteTable("card_entities", {
  cardId: text("card_id")
    .primaryKey()
    .references(() => card.id, { onDelete: "cascade" }),
  entities: text("entities", { mode: "json" }).notNull(),
});

export const documentRelation = sqliteTable(
  "document_relation",
  {
    id: text("id").primaryKey(),
    libraryKey: text("library_key").notNull(),
    path: text("path").notNull(),
    factId: text("fact_id").references(() => cardFact.id, {
      onDelete: "cascade",
    }),
    questionId: text("question_id").references(() => personQuestion.id, {
      onDelete: "cascade",
    }),
  },
  (t) => [
    foreignKey({
      columns: [t.libraryKey, t.path],
      foreignColumns: [documentText.libraryKey, documentText.path],
    }).onDelete("cascade"),
    index("document_relation_path").on(t.libraryKey, t.path),
    index("document_relation_fact").on(t.factId),
  ],
);

export const dossierEvent = sqliteTable(
  "dossier_event",
  {
    id: text("id").primaryKey(),
    libraryKey: text("library_key").notNull(),
    path: text("path").notNull(),
    payload: text("payload", { mode: "json" }).notNull(),
    confirmed: integer("confirmed", { mode: "boolean" }).notNull(),
    decidedBy: text("decided_by"),
    decidedAt: integer("decided_at", { mode: "timestamp_ms" }),
    decision: text("decision", { enum: ["confirm", "reject", "correct"] }),
    observedAt: integer("observed_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [
    index("dossier_source").on(t.libraryKey, t.path),
    foreignKey({
      columns: [t.libraryKey, t.path],
      foreignColumns: [documentText.libraryKey, documentText.path],
    }).onDelete("cascade"),
  ],
);

/** An anomaly already told to a member, so it is never told twice (D-318). */
export const dossierAlert = sqliteTable(
  "dossier_alert",
  {
    memberId: text("member_id")
      .notNull()
      .references(() => member.id, { onDelete: "cascade" }),
    alertKey: text("alert_key").notNull(),
    sentAt: integer("sent_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.memberId, t.alertKey] })],
);

/** When a workspace's new files are classified; no row means at once. */
export const documentIngestion = sqliteTable("document_ingestion", {
  workspaceId: text("workspace_id")
    .primaryKey()
    .references(() => workspace.id, { onDelete: "cascade" }),
  mode: text("mode", { enum: ["auto", "batch", "manual"] }).notNull(),
});
