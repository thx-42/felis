// An app's own server: real QuickJS, real SQLite, in its real thread.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { runBackend } from "./backend.ts";

let folder: string;
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "felis-backend-"));
});
afterEach(() => rm(folder, { recursive: true, force: true }));

const tables = {
  name: "migrations/0001.sql",
  sql: "CREATE TABLE task (id TEXT PRIMARY KEY, title TEXT NOT NULL);",
};
const code = `
export function add({ db, id }, { title }) {
  db.run("INSERT INTO task VALUES (?, ?)", id(), title);
  if (title === "") throw new Error("Donne un titre");
  return db.get("SELECT count(*) AS n FROM task").n;
}
export const titles = async ({ db }) => db.all("SELECT title FROM task").map((t) => t.title);
export const who = ({ user }) => user?.name ?? "visiteur";
export const sql = ({ db }, text) => db.all(text);
export const reach = () => [typeof process, typeof fetch, typeof require, typeof __felis];
export const spin = () => { for (;;); };
`;

const call = (
  name: string,
  input: unknown = null,
  over: { dry?: boolean; migrations?: (typeof tables)[]; user?: string } = {},
) =>
  runBackend({
    file: join(folder, "app.db"),
    server: code,
    migrations: over.migrations ?? [tables],
    call: {
      name,
      input: JSON.stringify(input),
      user: over.user === undefined ? null : { id: "u1", name: over.user },
    },
    dry: over.dry ?? false,
  });

test("data stays from one call to the next, and a failed call leaves nothing", async () => {
  expect(await call("add", { title: "Pain" })).toEqual({ value: "1" });
  expect(await call("add", { title: "" })).toEqual({ error: "Donne un titre" });
  expect(await call("add", { title: "Lait" }, { dry: true })).toEqual({
    value: "2",
  });
  expect(await call("titles")).toEqual({ value: '["Pain"]' });
  expect(await call("who")).toEqual({ value: '"visiteur"' });
  expect(await call("who", null, { user: "Teo" })).toEqual({ value: '"Teo"' });
});

test("the code reaches neither the machine, nor another file, nor felis's table", async () => {
  expect(await call("reach")).toEqual({
    value: JSON.stringify(Array(4).fill("undefined")),
  });
  for (const text of [
    `ATTACH DATABASE '${join(folder, "other.db")}' AS other`,
    `VACUUM INTO '${join(folder, "copy.db")}'`,
    "PRAGMA max_page_count = 1000000",
    "COMMIT",
    "SELECT * FROM _felis_migration",
  ]) {
    expect((await call("sql", text)).error, text).toBeDefined();
  }
  expect((await call("constructor")).error).toContain("no function");
});

test("a published migration cannot change; the next one can come", async () => {
  await call("add", { title: "Pain" });
  const changed = { ...tables, sql: `${tables.sql} -- other` };
  expect(
    (await call("titles", null, { migrations: [changed] })).error,
  ).toContain("cannot change");
  const more = {
    name: "migrations/0002.sql",
    sql: "ALTER TABLE task ADD COLUMN done INTEGER DEFAULT 0;",
  };
  expect(await call("titles", null, { migrations: [tables, more] })).toEqual({
    value: '["Pain"]',
  });
});

test("code or a query that never ends is cut, and the next call works", async () => {
  expect((await call("spin")).error).toBeDefined();
  const endless =
    "WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM n) SELECT max(x) FROM n";
  expect((await call("sql", endless)).error).toContain("in time");
  expect(await call("titles")).toEqual({ value: "[]" });
}, 20_000);
