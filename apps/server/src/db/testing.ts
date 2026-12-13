import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Database, openDatabase } from "./database.ts";

// Only cache the empty schema, never an account or a live connection.
// Closing the last connection checkpoints the WAL before we read the file.
let emptyDatabase: Buffer | undefined;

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
  const { db, close } = openDatabase(filePath);
  return {
    db,
    filePath,
    async cleanup() {
      close();
      await rm(directory, { recursive: true, force: true });
    },
  };
}
