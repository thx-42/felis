import {
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
// Only read inside references(): the cycle with schema.ts is harmless.
import { member, workspace } from "./schema.ts";

const date = (name: string) => integer(name, { mode: "timestamp_ms" });

/**
 * A computer of the workspace; its state lives in Docker, seen through the
 * spawner. Several agents work in it at once, each at its seat (D-242).
 */
export const computer = sqliteTable("computer", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id")
    .notNull()
    .references(() => workspace.id, { onDelete: "cascade" }),
  /** Given by a human; null shows « Computer <n> ». */
  name: text("name"),
  memoryMb: integer("memory_mb").notNull().default(2048),
  /** An agent unused for this long falls asleep; null: never. */
  sleepAfterMinutes: integer("sleep_after_minutes").default(15),
  /** Whether it reaches the devices of the local network (D-396). */
  localNetwork: integer("local_network", { mode: "boolean" })
    .notNull()
    .default(false),
  /** Null while it runs. */
  asleepAt: date("asleep_at"),
  /**
   * From before the seats: at the next start-up, each agent allowed here gets a
   * seat with a copy of the sessions they shared.
   */
  seatsPending: integer("seats_pending", { mode: "boolean" })
    .notNull()
    .default(true),
  createdAt: date("created_at").notNull(),
});

/** An agent's place in a computer: its own users, files and desktop. */
export const agentSeat = sqliteTable(
  "agent_seat",
  {
    id: text("id").primaryKey(),
    computerId: text("computer_id")
      .notNull()
      .references(() => computer.id, { onDelete: "cascade" }),
    /**
     * The agent, as a member of its home. Null once it is deleted: the row
     * stays, so its number never names another agent's files.
     */
    memberId: text("member_id").references(() => member.id, {
      onDelete: "set null",
    }),
    number: integer("number").notNull(),
    /** The user name in the computer, from the handle it had then. */
    name: text("name").notNull(),
    inherits: integer("inherits", { mode: "boolean" }).notNull(),
    /** Null while it is awake. */
    asleepAt: date("asleep_at"),
    lastUsedAt: date("last_used_at").notNull(),
  },
  (t) => [
    uniqueIndex("agent_seat_number").on(t.computerId, t.number),
    uniqueIndex("agent_seat_member").on(t.computerId, t.memberId),
  ],
);

/** What an agent did in computers on one day of its workspace (D-242). */
export const computerUsage = sqliteTable(
  "computer_usage",
  {
    memberId: text("member_id")
      .notNull()
      .references(() => member.id, { onDelete: "cascade" }),
    day: text("day").notNull(),
    activeMs: integer("active_ms").notNull(),
    browserMs: integer("browser_ms").notNull(),
    awakeMs: integer("awake_ms").notNull(),
    cpuMs: integer("cpu_ms").notNull(),
    /** Memory taken, added up over the awake time, in MiB × seconds. */
    memoryMbSeconds: integer("memory_mb_seconds").notNull(),
  },
  (t) => [primaryKey({ columns: [t.memberId, t.day] })],
);
