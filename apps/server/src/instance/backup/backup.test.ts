import { randomBytes } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { backupStateSchema, backupTicketSchema } from "@felis/shared";
import BetterSqlite3 from "better-sqlite3";
import { afterEach, expect, test } from "vitest";
import { createSignedInApp } from "../../api/testing.ts";
import { testPassword } from "../../auth/testing/account.ts";
import { createBackups, isDue } from "./backups.ts";
import { instanceBackups } from "./instance-backups.ts";
import { restoreExport } from "./restore.ts";

const quiet = { warn: () => undefined, info: () => undefined };
const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const clean of cleanups.splice(0)) await clean();
});

async function folder(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "felis-backup-"));
  cleanups.push(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

/** A small instance: a database, a note, and what a backup leaves out. */
async function fill(dir: string): Promise<void> {
  const db = new BetterSqlite3(join(dir, "felis.db"));
  db.pragma("journal_mode = WAL");
  db.exec("create table cat (name text); insert into cat values ('Minou')");
  db.close();
  await mkdir(join(dir, "workspaces", "w1"), { recursive: true });
  await writeFile(join(dir, "workspaces", "w1", "note.md"), "# Ménage");
  await writeFile(join(dir, "models-dev.json"), "{}");
}

const kept = async (dir: string) => {
  const names = await readdir(join(dir, "backups", "files"), {
    recursive: true,
  });
  return names.filter((name) => name.includes("/")).length;
};

test("a backup keeps each content once and forgets the old ones", async () => {
  const dir = await folder();
  await fill(dir);
  let now = new Date("2026-03-01T03:00:00Z");
  const backups = createBackups({
    dataDir: dir,
    logger: quiet,
    now: () => now,
  });
  const first = await backups.run();
  expect(first.files.map(({ path }) => path)).toEqual([
    "workspaces/w1/note.md",
  ]);
  now = new Date("2026-03-02T03:00:00Z");
  await writeFile(join(dir, "workspaces", "w1", "copy.md"), "# Ménage");
  await backups.run();
  expect(await kept(dir)).toBe(1);
  expect(await backups.state()).toMatchObject({ count: 2, failedAt: null });
  now = new Date("2026-03-20T03:00:00Z");
  await rm(join(dir, "workspaces"), { recursive: true });
  await backups.run();
  expect(await backups.state()).toMatchObject({
    count: 1,
    lastAt: now.toISOString(),
  });
  expect(await kept(dir)).toBe(0);
});

test("a backup is due at night, or once a night was missed", () => {
  const at = (day: number, hour: number) => new Date(2026, 2, day, hour);
  expect(isDue(undefined, at(1, 14))).toBe(true);
  expect(isDue(at(1, 3), at(1, 4))).toBe(false);
  expect(isDue(at(1, 3), at(2, 3))).toBe(true);
  expect(isDue(at(1, 3), at(2, 14))).toBe(true);
});

const passphrase = "un chat dort sur le toit";

async function exportingApp() {
  const vaultKey = randomBytes(32);
  const server = await createSignedInApp({
    backups: ({ dataDir }) =>
      instanceBackups({ dataDir, vaultKey, logger: quiet }),
  });
  cleanups.push(server.cleanup);
  await fill(server.dataDir);
  return { ...server, vaultKey };
}

test("the administrator exports everything, and it comes back elsewhere", async () => {
  const { browser, vaultKey } = await exportingApp();
  const wrong = await browser.post("/api/instance/backups/export", {
    password: "not my password",
    passphrase,
  });
  expect(wrong.status).toBe(403);
  const asked = await browser.post("/api/instance/backups/export", {
    password: testPassword,
    passphrase,
  });
  expect(asked.status).toBe(200);
  const { ticket } = backupTicketSchema.parse(await asked.json());
  const path = `/api/instance/backups/export/${ticket}`;
  const content = Buffer.from(await (await browser.get(path)).arrayBuffer());
  expect((await browser.get(path)).status).toBe(404);
  expect(content.includes("Minou")).toBe(false);

  const file = join(await folder(), "felis.felis");
  await writeFile(file, content);
  const dataDir = await folder();
  const restore = (phrase: string) =>
    restoreExport({ file, passphrase: phrase, dataDir, vaultKey: undefined });
  await expect(restore("another phrase")).rejects.toMatchObject({
    code: "BACKUP_NOT_OPENED",
  });
  expect(await readdir(dataDir)).toEqual([]);
  await restore(passphrase);
  const note = join(dataDir, "workspaces", "w1", "note.md");
  expect(await readFile(note, "utf8")).toBe("# Ménage");
  expect((await readFile(join(dataDir, "vault.key"), "utf8")).trim()).toBe(
    vaultKey.toString("base64"),
  );
  const db = new BetterSqlite3(join(dataDir, "felis.db"));
  expect(db.prepare("select name from cat").pluck().get()).toBe("Minou");
  db.close();
  await expect(restore(passphrase)).rejects.toMatchObject({
    code: "DATA_NOT_EMPTY",
  });
});

test("an altered export changes nothing", async () => {
  const { browser } = await exportingApp();
  const asked = await browser.post("/api/instance/backups/export", {
    password: testPassword,
    passphrase,
  });
  const { ticket } = backupTicketSchema.parse(await asked.json());
  const answer = await browser.get(`/api/instance/backups/export/${ticket}`);
  const content = Buffer.from(await answer.arrayBuffer());
  content[content.length - 1] = (content.at(-1) ?? 0) ^ 1;
  const file = join(await folder(), "felis.felis");
  await writeFile(file, content);
  const dataDir = await folder();
  await expect(
    restoreExport({ file, passphrase, dataDir, vaultKey: undefined }),
  ).rejects.toMatchObject({ code: "BACKUP_NOT_OPENED" });
  expect(await readdir(dataDir)).toEqual([]);
});

test("only the administrator sees and changes the backups", async () => {
  const { browser, signInSecondAccount } = await exportingApp();
  const other = await signInSecondAccount();
  expect((await other.get("/api/instance/backups")).status).toBe(403);
  const changed = await browser.post("/api/instance/backups/settings", {
    keepDays: 30,
  });
  expect(backupStateSchema.parse(await changed.json())).toEqual({
    keepDays: 30,
    count: 0,
    lastAt: null,
    failedAt: null,
    twoFactor: false,
  });
});
