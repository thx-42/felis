import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";
import { agentGroup } from "./org-schema.ts";
// Only read inside references(): the cycle with schema.ts is harmless.
import { member, workspace } from "./schema.ts";

const at = (name: string) => integer(name, { mode: "timestamp_ms" });

/** A board of the workspace: one by default, one per project if wanted (D-133). */
export const board = sqliteTable(
  "board",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** A fractional index: boards sort by it. */
    position: text("position").notNull(),
    createdAt: at("created_at").notNull(),
  },
  (t) => [index("board_workspace").on(t.workspaceId, t.position)],
);

/** A column of a board; its description tells agents what it means (D-132). */
export const boardColumn = sqliteTable(
  "board_column",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    boardId: text("board_id")
      .notNull()
      .references(() => board.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").notNull(),
    /** A fractional index: columns sort by it. */
    position: text("position").notNull(),
    createdAt: at("created_at").notNull(),
  },
  (t) => [index("board_column_board").on(t.boardId, t.position)],
);

export const boardCard = sqliteTable(
  "board_card",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    columnId: text("column_id")
      .notNull()
      .references(() => boardColumn.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    descriptionMd: text("description_md").notNull(),
    /** Its due calendar day as YYYY-MM-DD, when it has one. */
    dueDate: text("due_date"),
    /** A fractional index within the column. */
    position: text("position").notNull(),
    archivedAt: at("archived_at"),
    createdByMemberId: text("created_by_member_id").notNull(),
    createdAt: at("created_at").notNull(),
    updatedAt: at("updated_at").notNull(),
  },
  (t) => [index("board_card_column").on(t.columnId, t.position)],
);

/** A member, or a group whose chief shares the card out. */
export const cardAssignee = sqliteTable(
  "card_assignee",
  {
    id: text("id").primaryKey(),
    cardId: text("card_id")
      .notNull()
      .references(() => boardCard.id, { onDelete: "cascade" }),
    memberId: text("member_id").references(() => member.id, {
      onDelete: "cascade",
    }),
    groupId: text("group_id").references(() => agentGroup.id, {
      onDelete: "cascade",
    }),
  },
  (t) => [
    index("card_assignee_card").on(t.cardId),
    check(
      "card_assignee_one_target",
      sql`(${t.memberId} IS NULL) <> (${t.groupId} IS NULL)`,
    ),
  ],
);

/** Comments and what happened to a card, in order. */
export const cardActivity = sqliteTable(
  "card_activity",
  {
    id: text("id").primaryKey(),
    cardId: text("card_id")
      .notNull()
      .references(() => boardCard.id, { onDelete: "cascade" }),
    memberId: text("member_id").notNull(),
    kind: text("kind", {
      enum: [
        "comment",
        "created",
        "moved",
        "assigned",
        "unassigned",
        "archived",
        "restored",
      ],
    }).notNull(),
    /** A comment's Markdown. */
    bodyMd: text("body_md"),
    /** The columns of a move, or the assignee, as `cardActivitySchema` reads them. */
    data: text("data_json", { mode: "json" }).$type<Record<string, unknown>>(),
    createdAt: at("created_at").notNull(),
  },
  (t) => [index("card_activity_card").on(t.cardId, t.id)],
);
