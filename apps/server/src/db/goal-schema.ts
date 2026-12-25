import { fixedEfforts, goalPauses, goalStatuses } from "@felis/shared";
import {
  type AnySQLiteColumn,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";
import { boardCard } from "./board-schema.ts";
import { agentGroup } from "./org-schema.ts";
import { channel } from "./room-schema.ts";
// Only read inside references(): the cycle with schema.ts is harmless.
import { member, workspace } from "./schema.ts";

const at = (name: string) => integer(name, { mode: "timestamp_ms" });

/**
 * A goal, or a part of one that a chief gave (D-232). Turns, pause and card
 * belong to the goal itself (`parentId` null) and cover all its parts.
 */
export const goal = sqliteTable(
  "goal",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    parentId: text("parent_id").references((): AnySQLiteColumn => goal.id, {
      onDelete: "cascade",
    }),
    /** The goal it is a part of; itself when it is one. */
    rootId: text("root_id").notNull(),
    /** The card it was made from, off the board meanwhile (D-233). */
    cardId: text("card_id").references(() => boardCard.id, {
      onDelete: "cascade",
    }),
    /** Born in a closed room: only those who see it see the goal (D-230). */
    roomId: text("room_id").references(() => channel.id, {
      onDelete: "cascade",
    }),
    /** The reached goal whose result it goes on from. */
    afterGoalId: text("after_goal_id").references(
      (): AnySQLiteColumn => goal.id,
      { onDelete: "set null" },
    ),
    title: text("title").notNull(),
    objective: text("objective").notNull(),
    /** The agent in charge: a group's chief, for a group. */
    ownerMemberId: text("owner_member_id")
      .notNull()
      .references(() => member.id, { onDelete: "cascade" }),
    groupId: text("group_id").references(() => agentGroup.id, {
      onDelete: "set null",
    }),
    createdByMemberId: text("created_by_member_id").notNull(),
    /**
     * The agent whose power to launch goals decided this one: the one who set
     * it, or who took it when it was proposed. Null when a human made it.
     */
    launcherMemberId: text("launcher_member_id"),
    /** The human every turn works for; null when nobody asked. */
    requesterUserId: text("requester_user_id"),
    /** Who launched it; null when its agent may launch its own. */
    approvedBy: text("approved_by"),
    status: text("status", { enum: goalStatuses }).notNull(),
    paused: text("paused", { enum: goalPauses }),
    error: text("error"),
    /** Turns ended in error, one after the other. */
    failures: integer("failures").notNull().default(0),
    maxTurns: integer("max_turns").notNull(),
    /** Reasoning effort of its agents; null keeps each agent's own. */
    effort: text("effort", { enum: fixedEfforts }),
    turnsUsed: integer("turns_used").notNull().default(0),
    /** The hidden thread where its agent works, opened by the first turn. */
    threadId: text("thread_id"),
    /** The turn under way, or waiting for a human. */
    runId: text("run_id"),
    /** Its agent has something to do: the next turn may start. */
    due: integer("due", { mode: "boolean" }).notNull().default(false),
    /** What its agent is told at the next turn, one line per event. */
    news: text("news").notNull().default(""),
    report: text("report"),
    /** The last word of the discussion its agent has read. */
    readMessageId: text("read_message_id").notNull().default(""),
    createdAt: at("created_at").notNull(),
    endedAt: at("ended_at"),
  },
  (t) => [
    index("goal_root").on(t.rootId),
    index("goal_card").on(t.cardId),
    index("goal_after").on(t.afterGoalId),
    index("goal_thread").on(t.threadId),
  ],
);

export const goalCriterion = sqliteTable(
  "goal_criterion",
  {
    id: text("id").primaryKey(),
    goalId: text("goal_id")
      .notNull()
      .references(() => goal.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    met: integer("met", { mode: "boolean" }).notNull().default(false),
    note: text("note"),
  },
  (t) => [index("goal_criterion_goal").on(t.goalId)],
);

/** The discussion of everyone working on a goal. */
export const goalMessage = sqliteTable(
  "goal_message",
  {
    id: text("id").primaryKey(),
    /** The goal itself, never a part. */
    goalId: text("goal_id")
      .notNull()
      .references(() => goal.id, { onDelete: "cascade" }),
    authorMemberId: text("author_member_id").notNull(),
    bodyMd: text("body_md").notNull(),
    createdAt: at("created_at").notNull(),
  },
  (t) => [index("goal_message_goal").on(t.goalId, t.id)],
);

/** What they settled together: it holds once every party accepted it. */
export const goalAgreement = sqliteTable(
  "goal_agreement",
  {
    id: text("id").primaryKey(),
    goalId: text("goal_id")
      .notNull()
      .references(() => goal.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    bodyMd: text("body_md").notNull(),
    byMemberId: text("by_member_id").notNull(),
    decided: integer("decided", { mode: "boolean" }).notNull().default(false),
    /** Who settled it: the chief agent, or a human deciding for the absent. */
    decidedByMemberId: text("decided_by_member_id"),
    updatedAt: at("updated_at").notNull(),
  },
  (t) => [index("goal_agreement_goal").on(t.goalId)],
);

export const goalAgreementParty = sqliteTable(
  "goal_agreement_party",
  {
    agreementId: text("agreement_id")
      .notNull()
      .references(() => goalAgreement.id, { onDelete: "cascade" }),
    memberId: text("member_id").notNull(),
    accepted: integer("accepted", { mode: "boolean" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.agreementId, t.memberId] })],
);
