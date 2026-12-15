import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import BetterSqlite3 from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { type Database, openDatabase } from "./database.ts";
import * as schema from "./schema.ts";

// Only cache the empty schema, never an account or a live connection.
// Closing the last connection checkpoints the WAL before we read the file.
let emptyDatabase: Buffer | undefined;

function openPreMigrated(filePath: string): { db: Database; close(): void } {
  const sqlite = new BetterSqlite3(filePath);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("synchronous = OFF");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");
  return {
    db: drizzle(sqlite, { schema }),
    close: () => {
      if (sqlite.open) sqlite.close();
    },
  };
}

async function seedDatabase(filePath: string) {
  if (!emptyDatabase) {
    openDatabase(filePath).close();
    emptyDatabase = await readFile(filePath);
  } else {
    await writeFile(filePath, emptyDatabase);
  }
}

export async function createTestDatabase(): Promise<{
  db: Database;
  filePath: string;
  cleanup(): Promise<void>;
}> {
  const directory = await mkdtemp(join(tmpdir(), "felis-test-"));
  const filePath = join(directory, "felis.db");
  await seedDatabase(filePath);
  const { db, close } = openPreMigrated(filePath);
  return {
    db,
    filePath,
    async cleanup() {
      close();
      await rm(directory, { recursive: true, force: true });
    },
  };
}
