// An app's own server: real QuickJS, real SQLite, in its real thread.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  appDatabaseFile,
  type BackendTimeouts,
  backendExecArgv,
  dropAppData,
  runBackend,
} from "./backend.ts";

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
  over: {
    dry?: boolean;
    migrations?: (typeof tables)[];
    user?: string;
    timeouts?: BackendTimeouts;
  } = {},
) =>
  runBackend(
    {
      file: join(folder, "app.db"),
      server: code,
      migrations: over.migrations ?? [tables],
      call: {
        name,
        input: JSON.stringify(input),
        user: over.user === undefined ? null : { id: "u1", name: over.user },
      },
      dry: over.dry ?? false,
    },
    over.timeouts,
  );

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

const shortTimeouts: BackendTimeouts = {
  codeMs: 80,
  killMs: 250,
  waitMs: 150,
};

test("code or a query that never ends is cut, and the next call works", async () => {
  expect(
    (await call("spin", null, { timeouts: shortTimeouts })).error,
  ).toBeDefined();
  const endless =
    "WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM n) SELECT max(x) FROM n";
  expect(
    (await call("sql", endless, { timeouts: shortTimeouts })).error,
  ).toContain("in time");
  expect(await call("titles")).toEqual({ value: "[]" });
}, 20_000);

test("a query after its transaction was rolled back writes nothing", async () => {
  const unique = {
    name: "migrations/0001.sql",
    sql: "CREATE TABLE line (n INTEGER UNIQUE);",
  };
  const server = `
export const first = ({ db }) => { db.run("INSERT INTO line VALUES (1)"); };
export const sneak = ({ db }) => {
  try { db.run("INSERT OR ROLLBACK INTO line VALUES (1)"); } catch {}
  try { db.run("INSERT INTO line VALUES (2)"); } catch {}
  return "done";
};
export const lines = ({ db }) => db.all("SELECT n FROM line").map((l) => l.n);
`;
  const run = (name: string, dry = false) =>
    runBackend({
      file: join(folder, "lines.db"),
      server,
      migrations: [unique],
      call: { name, input: "null", user: null },
      dry,
    });
  await run("first");
  expect((await run("sneak", true)).error).toContain("rolled back");
  expect((await run("sneak")).error).toContain("rolled back");
  expect(await run("lines")).toEqual({ value: "[1]" });
});

test("each artifact gets its own isolated database directory and write grant", async () => {
  const first = await appDatabaseFile(folder, "art-1");
  const second = await appDatabaseFile(folder, "art-2");
  const firstWrite = backendExecArgv(first).filter((arg) =>
    arg.startsWith("--allow-fs-write="),
  );
  const secondWrite = backendExecArgv(second).filter((arg) =>
    arg.startsWith("--allow-fs-write="),
  );
  expect(firstWrite).not.toEqual(secondWrite);
  expect(firstWrite.some((arg) => arg.includes("art-1"))).toBe(true);
  expect(secondWrite.some((arg) => arg.includes("art-2"))).toBe(true);
  await dropAppData(folder, "art-1");
  await dropAppData(folder, "art-2");
});

test("the sandbox only reads its runtime and writes the app's data folder", () => {
  const dataFolder = join(folder, "data");
  const args = backendExecArgv(join(dataFolder, "app.db"));
  expect(args).toContain("--permission");
  expect(args.join(" ")).not.toContain("=*");
  expect(args).toContain(`--allow-fs-read=${dataFolder}`);
  expect(args).toContain(`--allow-fs-write=${dataFolder}`);
  expect(
    args.filter((arg) => arg.startsWith("--allow-fs-read=")).length,
  ).toBeGreaterThan(1);
  expect(
    backendExecArgv(null).some((arg) => arg.startsWith("--allow-fs-write=")),
  ).toBe(false);
});

test("the answer is limited in bytes, not in characters", async () => {
  const server = `export const say = ({}, { text, times }) => text.repeat(times);`;
  const say = (text: string, times: number) =>
    runBackend({
      file: join(folder, "say.db"),
      server,
      migrations: [],
      call: { name: "say", input: JSON.stringify({ text, times }), user: null },
      dry: false,
    });
  // Two bytes of JSON quotes around the text.
  expect((await say("a", 999_998)).error).toBeUndefined();
  expect((await say("a", 999_999)).error).toContain("too large");
  expect((await say("€", 400_000)).error).toContain("too large");
});

test("a call that waited too long never runs, and another app goes first", async () => {
  const slow = Promise.allSettled(
    Array.from({ length: 5 }, () =>
      call("spin", null, { timeouts: shortTimeouts }),
    ),
  );
  const late = expect(
    call("add", { title: "Tard" }, { timeouts: shortTimeouts }),
  ).rejects.toMatchObject({
    code: "ARTIFACT_BUSY",
  });
  const other = runBackend({
    file: join(folder, "other.db"),
    server: code,
    migrations: [tables],
    call: { name: "titles", input: "null", user: null },
    dry: false,
  });
  expect(await other).toEqual({ value: "[]" });
  await late;
  await slow;
  expect(await call("titles")).toEqual({ value: "[]" });
}, 20_000);
