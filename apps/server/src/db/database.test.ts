import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "@felis/shared";
import BetterSqlite3 from "better-sqlite3";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { expect, test } from "vitest";
import { AppError } from "../errors.ts";
import { type Database, openDatabase } from "./database.ts";
import { newId } from "./id.ts";
import * as schema from "./schema.ts";
import { createTestDatabase } from "./testing.ts";

async function withDatabase<T>(
  run: (db: Database, filePath: string) => T | Promise<T>,
): Promise<T> {
  const testDb = await createTestDatabase();
  try {
    return await run(testDb.db, testDb.filePath);
  } finally {
    await testDb.cleanup();
  }
}

function seedConversation(db: Database, workspaceId: string) {
  db.insert(schema.workspace)
    .values({
      id: workspaceId,
      name: "Maison",
      icon: "M",
      locale: "fr",
      timezone: "UTC",
      createdAt: new Date(),
    })
    .run();
  const channelId = newId();
  db.insert(schema.channel)
    .values({ id: channelId, workspaceId, kind: "room", name: "général" })
    .run();
  const threadId = newId();
  db.insert(schema.thread)
    .values({
      id: threadId,
      channelId,
      title: "Bienvenue",
      createdByMemberId: newId(),
      createdAt: new Date(),
    })
    .run();
  db.insert(schema.message)
    .values({
      id: newId(),
      threadId,
      authorMemberId: newId(),
      bodyMd: "Bonjour",
      createdAt: new Date(),
    })
    .run();
  return { channelId, threadId };
}

test("opens with WAL and foreign keys enforced", async () => {
  await withDatabase((db) => {
    const journal = db.get<{ journal_mode: string }>(sql`pragma journal_mode`);
    const foreignKeys = db.get<{ foreign_keys: number }>(
      sql`pragma foreign_keys`,
    );
    expect(journal?.journal_mode).toBe("wal");
    expect(foreignKeys?.foreign_keys).toBe(1);
  });
});

test("keeps data across a close and reopen", async () => {
  const directory = await mkdtemp(join(tmpdir(), "felis-test-"));
  try {
    const filePath = join(directory, "felis.db");
    const id = newId();
    const first = openDatabase(filePath);
    first.db
      .insert(schema.workspace)
      .values({
        id,
        name: "Maison",
        icon: "M",
        locale: "fr",
        timezone: "UTC",
        createdAt: new Date(),
      })
      .run();
    first.close();

    const reopened = openDatabase(filePath);
    try {
      const row = reopened.db
        .select()
        .from(schema.workspace)
        .where(eq(schema.workspace.id, id))
        .get();
      expect(row?.name).toBe("Maison");
    } finally {
      reopened.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("refuses a duplicate handle", async () => {
  await withDatabase((db) => {
    db.insert(schema.handle)
      .values({ handle: "minou", agentId: newId() })
      .run();
    expect(() =>
      db
        .insert(schema.handle)
        .values({ handle: "minou", userId: newId() })
        .run(),
    ).toThrow();
  });
});

test("refuses a member with both a user and an agent", async () => {
  await withDatabase((db) => {
    const workspaceId = newId();
    db.insert(schema.workspace)
      .values({
        id: workspaceId,
        name: "Maison",
        icon: "M",
        locale: "fr",
        timezone: "UTC",
        createdAt: new Date(),
      })
      .run();
    expect(() =>
      db
        .insert(schema.member)
        .values({
          id: newId(),
          workspaceId,
          userId: newId(),
          agentId: newId(),
          role: "member",
        })
        .run(),
    ).toThrow();
  });
});

test("deleting a workspace cascades to channels, threads and messages", async () => {
  await withDatabase((db) => {
    const workspaceId = newId();
    seedConversation(db, workspaceId);

    db.delete(schema.workspace)
      .where(eq(schema.workspace.id, workspaceId))
      .run();

    expect(db.select().from(schema.channel).all()).toHaveLength(0);
    expect(db.select().from(schema.thread).all()).toHaveLength(0);
    expect(db.select().from(schema.message).all()).toHaveLength(0);
  });
});

test("increments event sequence", async () => {
  await withDatabase((db) => {
    const workspaceId = newId();
    seedConversation(db, workspaceId);
    for (const type of ["thread.created", "message.created"] as const) {
      db.insert(schema.event)
        .values({
          workspaceId,
          type,
          payloadJson: {},
          createdAt: new Date(),
        })
        .run();
    }
    const seqs = db
      .select({ seq: schema.event.seq })
      .from(schema.event)
      .all()
      .map((row) => row.seq);
    expect(seqs[1]).toBeGreaterThan(seqs[0] ?? 0);
  });
});

test("reports an impossible path as DATABASE_OPEN_FAILED", () => {
  const open = () => openDatabase("/dev/null/felis.db");
  expect(open).toThrow(AppError);
  try {
    open();
  } catch (error) {
    expect(error).toMatchObject({ code: "DATABASE_OPEN_FAILED" });
  }
});

/** A copy of the migrations, as an older version of felis had them. */
async function migrateWith(
  directory: string,
  filePath: string,
  kept: (tag: string, index: number) => boolean,
  fill?: (old: BetterSqlite3.Database) => void,
): Promise<void> {
  const migrationsFolder = join(directory, "drizzle");
  await cp(new URL("../../drizzle/", import.meta.url), migrationsFolder, {
    recursive: true,
  });
  const journalFile = join(migrationsFolder, "meta/_journal.json");
  const journal = z
    .looseObject({ entries: z.array(z.looseObject({ tag: z.string() })) })
    .parse(JSON.parse(await readFile(journalFile, "utf8")));
  journal.entries = journal.entries.filter(({ tag }, at) => kept(tag, at));
  await writeFile(journalFile, JSON.stringify(journal));
  const old = new BetterSqlite3(filePath);
  migrate(drizzle(old), { migrationsFolder });
  fill?.(old);
  old.close();
}

test("a database that tried the computers' seats first still opens", async () => {
  const directory = await mkdtemp(join(tmpdir(), "felis-order-"));
  const filePath = join(directory, "felis.db");
  try {
    // That version had the two migrations of the seats, not the artifacts' one.
    await migrateWith(
      directory,
      filePath,
      (tag, at) => at < 86 && tag !== "0083_artifact_threads",
    );

    const { db, close } = openDatabase(filePath);
    expect(db.select().from(schema.agentSeat).all()).toEqual([]);
    expect(
      db.select({ made: schema.thread.forArtifact }).from(schema.thread).all(),
    ).toEqual([]);
    close();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("a database already on 0107 gets the document library's tables and stages", async () => {
  const directory = await mkdtemp(join(tmpdir(), "felis-order-"));
  const filePath = join(directory, "felis.db");
  try {
    await migrateWith(
      directory,
      filePath,
      (tag) => tag <= "0107_document_ingestion",
      (old) => {
        const add = old.prepare(
          "INSERT INTO document_text (library_key, path, status, added_at) VALUES ('w', ?, ?, 1)",
        );
        for (const status of ["read", "failed", "waiting", "unclassified"])
          add.run(`documents/${status}.txt`, status);
      },
    );

    const { db, close } = openDatabase(filePath);
    const stages = db
      .select({
        path: schema.documentText.path,
        stage: schema.documentText.stage,
      })
      .from(schema.documentText)
      .orderBy(schema.documentText.path)
      .all();
    expect(stages.map((row) => row.stage)).toEqual([
      "failed",
      "done",
      "textOnly",
      "textOnly",
    ]);
    expect(db.select().from(schema.followUp).all()).toEqual([]);
    expect(db.all(sql`SELECT * FROM party_observation`)).toEqual([]);
    close();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
