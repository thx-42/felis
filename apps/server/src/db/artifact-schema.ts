import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { user } from "./auth-schema.ts";
// Only read inside references(): the cycle with schema.ts is harmless.
import { agent, member, thread, workspace } from "./schema.ts";

const at = (name: string) => integer(name, { mode: "timestamp_ms" });

/** A web page or a design an agent made, with its versions (D-119). */
export const artifact = sqliteTable(
  "artifact",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    /** The unguessable part of its public address, `/a/<slug>`. */
    slug: text("slug").notNull(),
    kind: text("kind", { enum: ["app", "design"] }).notNull(),
    title: text("title").notNull(),
    visibility: text("visibility", {
      enum: ["private", "workspace", "public"],
    }).notNull(),
    /** The agent that made it; null once that member is gone. */
    authorMemberId: text("author_member_id").references(() => member.id, {
      onDelete: "set null",
    }),
    /** The conversation it was born in. */
    threadId: text("thread_id").references(() => thread.id, {
      onDelete: "set null",
    }),
    /**
     * Its own conversation, opened the first time it is asked for (D-245). No
     * key: adding one to the column would rebuild the table.
     */
    chatThreadId: text("chat_thread_id"),
    /** The human it was made for: alone to see it while private. */
    ownerUserId: text("owner_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    /**
     * Set: only those who see this room reach it (D-230). No key: once the
     * room is gone, the artifact stays with its owner.
     */
    roomId: text("room_id"),
    version: integer("version").notNull(),
    createdAt: at("created_at").notNull(),
    updatedAt: at("updated_at").notNull(),
  },
  (t) => [
    check("artifact_kind_valid", sql`${t.kind} IN ('app', 'design')`),
    check(
      "artifact_visibility_valid",
      sql`${t.visibility} IN ('private', 'workspace', 'public')`,
    ),
    uniqueIndex("artifact_slug_unique").on(t.slug),
    uniqueIndex("artifact_chat_thread_unique").on(t.chatThreadId),
    index("artifact_workspace_index").on(t.workspaceId, t.updatedAt),
  ],
);

/** One published state of an artifact: never changed afterwards. */
export const artifactVersion = sqliteTable(
  "artifact_version",
  {
    artifactId: text("artifact_id")
      .notNull()
      .references(() => artifact.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    authorMemberId: text("author_member_id").references(() => member.id, {
      onDelete: "set null",
    }),
    createdAt: at("created_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.artifactId, t.number] })],
);

/** A file of a version, pointing at its content by hash. */
export const artifactFile = sqliteTable(
  "artifact_file",
  {
    artifactId: text("artifact_id")
      .notNull()
      .references(() => artifact.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    path: text("path").notNull(),
    hash: text("hash")
      .notNull()
      .references(() => artifactBlob.hash),
  },
  (t) => [primaryKey({ columns: [t.artifactId, t.version, t.path] })],
);

/** File contents, shared by every version that did not change them. */
export const artifactBlob = sqliteTable("artifact_blob", {
  /** SHA-256 of the content, hex. */
  hash: text("hash").primaryKey(),
  content: text("content").notNull(),
  size: integer("size").notNull(),
});

/** The current version of a compiled app, ready to serve (D-234). */
export const artifactBuild = sqliteTable("artifact_build", {
  artifactId: text("artifact_id")
    .primaryKey()
    .references(() => artifact.id, { onDelete: "cascade" }),
  version: integer("version").notNull(),
  script: text("script"),
  style: text("style"),
  /** Its server, only ever run by felis (D-235). */
  server: text("server"),
});

/** The artifact an agent draws as its own page, kept up to date. */
export const agentPage = sqliteTable("agent_page", {
  agentId: text("agent_id")
    .primaryKey()
    .references(() => agent.id, { onDelete: "cascade" }),
  artifactId: text("artifact_id")
    .notNull()
    .references(() => artifact.id, { onDelete: "cascade" }),
});

/** What an app keeps with `felis.storage` (D-122). */
export const artifactDatum = sqliteTable(
  "artifact_datum",
  {
    artifactId: text("artifact_id")
      .notNull()
      .references(() => artifact.id, { onDelete: "cascade" }),
    /** `shared`, or the id of the human the value belongs to. */
    owner: text("owner").notNull(),
    key: text("key").notNull(),
    /** JSON text. */
    value: text("value").notNull(),
    updatedAt: at("updated_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.artifactId, t.owner, t.key] })],
);

/** A pin a human put on a design's board, sent to its agent (D-123). */
export const artifactComment = sqliteTable(
  "artifact_comment",
  {
    id: text("id").primaryKey(),
    artifactId: text("artifact_id")
      .notNull()
      .references(() => artifact.id, { onDelete: "cascade" }),
    /** The version it was made on: a later one settles it. */
    version: integer("version").notNull(),
    board: text("board").notNull(),
    /** Where on the board, in its own pixels; none for the whole board. */
    x: integer("x"),
    y: integer("y"),
    /** The element it is about, by the number the editor gives (D-126). */
    element: integer("element"),
    /** The element's style group (`data-style`), when it has one. */
    groupName: text("group_name"),
    /** Whether it is about every element of the group or this one alone. */
    scope: text("scope", { enum: ["all", "one"] }),
    text: text("text").notNull(),
    authorUserId: text("author_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: at("created_at").notNull(),
  },
  (t) => [index("artifact_comment_index").on(t.artifactId, t.createdAt)],
);
