import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
// Only read inside references(): the cycle with schema.ts is harmless.
import { member, workspace } from "./schema.ts";

const at = (name: string) => integer(name, { mode: "timestamp_ms" });
const workspaceRef = () =>
  text("workspace_id")
    .notNull()
    .references(() => workspace.id, { onDelete: "cascade" });
const memberRef = (name: string) =>
  text(name).references(() => member.id, { onDelete: "set null" });

/** A group of cards (Family, Clients…): it sorts, it gives no right (D-299). */
export const circle = sqliteTable("circle", {
  id: text("id").primaryKey(),
  workspaceId: workspaceRef(),
  name: text("name").notNull(),
  position: integer("position").notNull(),
  createdByMemberId: memberRef("created_by_member_id"),
  createdAt: at("created_at").notNull(),
});

/**
 * A person or a company the workspace knows: a member, or someone the agents
 * met (a plumber, a client) who never talks to them (D-299).
 */
export const card = sqliteTable(
  "card",
  {
    id: text("id").primaryKey(),
    workspaceId: workspaceRef(),
    kind: text("kind", { enum: ["member", "person", "company"] }).notNull(),
    /** Only a member's card: the member it is. */
    memberId: text("member_id").references(() => member.id, {
      onDelete: "set null",
    }),
    circleId: text("circle_id")
      .notNull()
      .references(() => circle.id),
    name: text("name").notNull(),
    status: text("status", { enum: ["provisional", "confirmed"] }).notNull(),
    /** Whose data it was born from: they and the admins see it. */
    ownerMemberId: memberRef("owner_member_id"),
    /** The library file it was born from, if any. */
    originDocPath: text("origin_doc_path"),
    createdByMemberId: memberRef("created_by_member_id"),
    createdAt: at("created_at").notNull(),
  },
  (t) => [
    index("card_workspace").on(t.workspaceId),
    uniqueIndex("card_member").on(t.memberId),
  ],
);

const cardRef = () =>
  text("card_id")
    .notNull()
    .references(() => card.id, { onDelete: "cascade" });

/** What is known of a card, always with where it comes from. */
export const cardFact = sqliteTable(
  "card_fact",
  {
    id: text("id").primaryKey(),
    cardId: cardRef(),
    key: text("key").notNull(),
    value: text("value").notNull(),
    /** Who or what said it: a member, or an agent from a document. */
    source: text("source").notNull(),
    sourceDocPath: text("source_doc_path"),
    /** From 0 to 100. */
    confidence: integer("confidence").notNull(),
    addedByMemberId: memberRef("added_by_member_id"),
    addedAt: at("added_at").notNull(),
    confirmed: integer("confirmed", { mode: "boolean" }).notNull(),
  },
  (t) => [index("card_fact_card").on(t.cardId)],
);

/** The other names a card is known by ("Also called"). */
export const cardAlias = sqliteTable(
  "card_alias",
  {
    cardId: cardRef(),
    name: text("name").notNull(),
    confirmed: integer("confirmed", { mode: "boolean" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.cardId, t.name] })],
);

/** How agents call a card, by whom they talk to: `member:<id>`, `role:<id>`, `external`. */
export const cardName = sqliteTable(
  "card_name",
  {
    cardId: cardRef(),
    audience: text("audience").notNull(),
    value: text("value").notNull(),
  },
  (t) => [primaryKey({ columns: [t.cardId, t.audience] })],
);

/** Notes on a card, only added: a correction is a new note. */
export const cardNote = sqliteTable("card_note", {
  id: text("id").primaryKey(),
  cardId: cardRef(),
  body: text("body").notNull(),
  authorMemberId: memberRef("author_member_id"),
  at: at("at").notNull(),
});

/**
 * A question about people, asked to the one it concerns and the admins: the
 * first answer settles it, the others see by whom (D-299).
 */
export const personQuestion = sqliteTable(
  "person_question",
  {
    id: text("id").primaryKey(),
    workspaceId: workspaceRef(),
    cardId: text("card_id").references(() => card.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["fact", "match"] }).notNull(),
    /** What the answer applies: for "fact", the fact to write; for "match", the party to link. */
    payload: text("payload", { mode: "json" }).notNull(),
    question: text("question").notNull(),
    recipientIds: text("recipient_ids", { mode: "json" })
      .$type<string[]>()
      .notNull(),
    answer: text("answer", { enum: ["yes", "no"] }),
    answeredByMemberId: memberRef("answered_by_member_id"),
    askedByMemberId: memberRef("asked_by_member_id"),
    createdAt: at("created_at").notNull(),
    answeredAt: at("answered_at"),
  },
  (t) => [
    index("person_question_workspace").on(t.workspaceId),
    index("person_question_card").on(t.cardId),
  ],
);

export const rejectedFact = sqliteTable(
  "rejected_fact",
  {
    cardId: cardRef(),
    key: text("key").notNull(),
    value: text("value").notNull(),
  },
  (t) => [primaryKey({ columns: [t.cardId, t.key, t.value] })],
);
