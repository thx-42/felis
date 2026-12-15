import { eq, sql } from "drizzle-orm";
import { expect, test } from "vitest";
import type { Database } from "./database.ts";
import { newId } from "./id.ts";
import * as schema from "./schema.ts";
import { createTestDatabase } from "./testing.ts";

async function withDatabase<T>(
  run: (db: Database) => T | Promise<T>,
): Promise<T> {
  const testDb = await createTestDatabase();
  try {
    return await run(testDb.db);
  } finally {
    await testDb.cleanup();
  }
}

function seedPersonalOwner(db: Database): string {
  const now = new Date();
  const userId = newId();
  db.insert(schema.user)
    .values({
      id: userId,
      name: "Teo",
      email: "teo@test.invalid",
      handle: "teo",
      createdAt: now,
      updatedAt: now,
    })
    .run();
  const workspaceId = newId();
  db.insert(schema.workspace)
    .values({
      id: workspaceId,
      name: "Perso",
      icon: "*",
      locale: "fr",
      timezone: "UTC",
      ownerUserId: userId,
      createdAt: now,
    })
    .run();
  const agentId = newId();
  db.insert(schema.handle).values({ handle: "moka-perso", agentId }).run();
  db.insert(schema.agent)
    .values({
      id: agentId,
      workspaceId,
      handle: "moka-perso",
      filePath: "/tmp/moka-perso.md",
      ownerUserId: userId,
    })
    .run();
  const memberId = newId();
  db.insert(schema.member)
    .values({ id: memberId, workspaceId, userId, role: "owner" })
    .run();
  db.insert(schema.memory)
    .values({
      id: newId(),
      workspaceId,
      ownerMemberId: null,
      type: "permanent",
      pinned: false,
      text: "Teo préfère le thé.",
      aboutUserId: userId,
      travels: false,
      authorMemberId: memberId,
      createdAt: now,
      updatedAt: now,
    })
    .run();
  return userId;
}

test("personal ownership foreign keys cascade and hot indexes exist", async () => {
  await withDatabase((db) => {
    for (const [table, column] of [
      ["agent", "owner_user_id"],
      ["workspace", "owner_user_id"],
      ["memory", "about_user_id"],
    ] as const) {
      const foreignKey = db.get<{ on_delete: string }>(
        sql`SELECT "on_delete" FROM pragma_foreign_key_list(${table}) WHERE "from" = ${column}`,
      );
      expect(foreignKey?.on_delete).toBe("CASCADE");
    }
    for (const name of [
      "event_run_index",
      "run_thread_index",
      "thread_channel_index",
      "project_session_card_index",
      "calendar_entry_sensor_starts_index",
      "calendar_entry_workspace_starts_index",
    ]) {
      expect(
        db.get<{ name: string }>(
          sql`SELECT name FROM sqlite_master WHERE type = 'index' AND name = ${name}`,
        )?.name,
      ).toBe(name);
    }
  });
});

test("deleting a user removes their personal workspace, agent and memory", async () => {
  await withDatabase((db) => {
    const userId = seedPersonalOwner(db);
    db.delete(schema.user).where(eq(schema.user.id, userId)).run();
    expect(db.select().from(schema.workspace).all()).toEqual([]);
    expect(db.select().from(schema.agent).all()).toEqual([]);
    expect(db.select().from(schema.memory).all()).toEqual([]);
  });
});
