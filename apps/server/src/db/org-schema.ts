import { chiefPowers, groupColors } from "@felis/shared";
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { member, workspace } from "./schema.ts";

/** What a team's chief may do to its agents (D-244). */
const chiefPower = (name: string) =>
  text(name, { enum: chiefPowers }).notNull().default("no");
const flag = (name: string) =>
  integer(name, { mode: "boolean" }).notNull().default(false);

/**
 * A role in one workspace, the highest first by position, as Discord's. One
 * with a chief is a team, a group of agents in the org chart (D-131, D-244).
 */
export const agentGroup = sqliteTable(
  "agent_group",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    color: text("color", { enum: groupColors }).notNull(),
    chiefMemberId: text("chief_member_id").references(() => member.id, {
      onDelete: "set null",
    }),
    position: integer("position").notNull(),
    team: integer("is_team", { mode: "boolean" }).notNull().default(true),
    locked: flag("locked"),
    managesWorkspace: flag("manages_workspace"),
    managesAgents: flag("manages_agents"),
    managesRoles: flag("manages_roles"),
    managesRooms: flag("manages_rooms"),
    chiefCreates: chiefPower("chief_creates"),
    chiefUpdates: chiefPower("chief_updates"),
    chiefDeletes: chiefPower("chief_deletes"),
    /** What the agents may do for its members; null: the default (D-297). */
    forThem: text("for_them", { mode: "json" }).$type<unknown>(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [uniqueIndex("agent_group_workspace_name").on(t.workspaceId, t.name)],
);

/**
 * Where an agent's seat stands in its workspace's org chart: a seat, not the
 * agent's file, so a visiting personal agent has a place too (D-131).
 */
export const orgPlace = sqliteTable("org_place", {
  memberId: text("member_id")
    .primaryKey()
    .references(() => member.id, { onDelete: "cascade" }),
  reportsToMemberId: text("reports_to_member_id").references(() => member.id, {
    onDelete: "set null",
  }),
  groupId: text("group_id").references(() => agentGroup.id, {
    onDelete: "set null",
  }),
});

/**
 * Who holds a role: everyone but a team's agents, whose seat in the org chart
 * already says it (`org_place`), so that they have one team at most.
 */
export const roleMember = sqliteTable(
  "role_member",
  {
    roleId: text("role_id")
      .notNull()
      .references(() => agentGroup.id, { onDelete: "cascade" }),
    memberId: text("member_id")
      .notNull()
      .references(() => member.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.roleId, t.memberId] }),
    index("role_member_member").on(t.memberId),
  ],
);

// People cards belong with the organisation (D-299).
export * from "./follow-up-schema.ts";
export * from "./people-schema.ts";
