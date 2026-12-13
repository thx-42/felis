import { createHash } from "node:crypto";
import { constants, DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { backendLimits } from "./backend-protocol.ts";

const pageBytes = 4096;
/** felis's own table in the app's database, closed to its code. */
const ledger = "_felis_migration";

const refused = new Set([
  constants.SQLITE_ATTACH,
  constants.SQLITE_DETACH,
  constants.SQLITE_TRANSACTION,
  constants.SQLITE_SAVEPOINT,
]);

/** The app's SQL stays in its own file, and in the transaction of its call. */
function guard(database: DatabaseSync): void {
  database.setAuthorizer((action, first) => {
    const closed =
      refused.has(action) ||
      (action === constants.SQLITE_PRAGMA && first !== "data_version") ||
      first === ledger;
    return closed ? constants.SQLITE_DENY : constants.SQLITE_OK;
  });
}

export function openAppDatabase(file: string | null): DatabaseSync {
  const database = new DatabaseSync(file ?? ":memory:", { timeout: 2_000 });
  database.exec(`PRAGMA page_size = ${pageBytes};
PRAGMA max_page_count = ${Math.floor(backendLimits.databaseBytes / pageBytes)};
PRAGMA temp_store = MEMORY;
PRAGMA foreign_keys = ON;`);
  return database;
}

/**
 * Brings the app's tables up to date, inside the caller's transaction. One
 * already applied never changes: the data it shaped is there.
 */
export function migrate(
  database: DatabaseSync,
  migrations: readonly { name: string; sql: string }[],
): void {
  database.setAuthorizer(null);
  database.exec(
    `CREATE TABLE IF NOT EXISTS ${ledger} (name TEXT PRIMARY KEY, hash TEXT NOT NULL)`,
  );
  const known = database.prepare(`SELECT hash FROM ${ledger} WHERE name = ?`);
  const note = database.prepare(`INSERT INTO ${ledger} VALUES (?, ?)`);
  for (const { name, sql } of migrations) {
    const hash = createHash("sha256").update(sql).digest("hex");
    const applied = known.get(name);
    if (applied?.hash === hash) continue;
    if (applied !== undefined) {
      throw new Error(
        `${name} was already applied and cannot change: put it back as it was and add a new migration`,
      );
    }
    guard(database);
    try {
      database.exec(sql);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`${name}: ${detail}`);
    } finally {
      database.setAuthorizer(null);
    }
    note.run(name, hash);
  }
  guard(database);
}

const querySchema = z.object({
  how: z.enum(["all", "get", "run"]),
  sql: z.string(),
  values: z.array(
    z
      .union([z.string(), z.number(), z.null(), z.boolean()])
      .transform((value) =>
        typeof value === "boolean" ? Number(value) : value,
      ),
  ),
});

/** One query of the app's code, given and answered as JSON text. */
export function runQuery(database: DatabaseSync, text: string): string {
  const { how, sql, values } = querySchema.parse(JSON.parse(text));
  const statement = database.prepare(sql);
  if (how === "all") return JSON.stringify(statement.all(...values));
  if (how === "get") return JSON.stringify(statement.get(...values) ?? null);
  const { changes, lastInsertRowid } = statement.run(...values);
  return JSON.stringify({ changes, lastInsertRowid: Number(lastInsertRowid) });
}
