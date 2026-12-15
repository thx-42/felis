// What an older version kept elsewhere: chiefs' powers and who sees a room (D-244).
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import BetterSqlite3 from "better-sqlite3";
import { eq } from "drizzle-orm";
import pino from "pino";
import { afterEach, expect, test } from "vitest";
import { readAgentFile, writeAgentFile } from "../agents/agent-store.ts";
import { createSignedInApp } from "../api/testing.ts";
import { agent, member } from "../db/schema.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { moveChiefPowersToTeams } from "./chief-powers.ts";
import { readRoleBook } from "./role-book.ts";

let cleanup: (() => unknown) | undefined;
afterEach(async () => {
  await cleanup?.();
  cleanup = undefined;
});

test("a chief's powers leave its file for the team made of its reports", async () => {
  const server = await createSignedInApp();
  cleanup = server.cleanup;
  const { ws, agentId } = await workspaceWithMoka(server);
  await server.browser.post(`/api/workspaces/${ws}/agents`, {
    handle: "pixel",
    name: "Pixel",
    description: "",
    appearance: { hue: 30, pattern: "solid" },
    provider: "deepseek",
    model: "deepseek-chat",
    body: "Tu es Pixel.",
  });
  const rows = server.db
    .select({ seat: member.id, id: agent.id, path: agent.filePath })
    .from(agent)
    .innerJoin(member, eq(member.agentId, agent.id))
    .all();
  const moka = rows.find((row) => row.id === agentId);
  const pixel = rows.find((row) => row.id !== agentId);
  if (!moka || !pixel) throw new Error("no agents");
  await server.browser.get(`/api/workspaces/${ws}/org/places/${pixel.seat}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ reportsTo: moka.seat, groupId: null }),
  });
  const file = await readAgentFile(moka.path);
  const approve = { create: true, update: false, delete: true };
  const header = { ...file.header, manageReports: { approve } };
  await writeAgentFile(moka.path, { ...file, header });

  await moveChiefPowersToTeams(server.db, pino({ enabled: false }));
  const [team] = readRoleBook(server.db, ws).roles;
  expect(team).toMatchObject({
    name: "Moka",
    team: true,
    chiefMemberId: moka.seat,
    chiefMay: { create: "ask", update: "alone", delete: "ask" },
  });
  expect(team?.memberIds.sort()).toEqual([moka.seat, pixel.seat].sort());
  expect((await readAgentFile(moka.path)).header.manageReports).toBe(undefined);
});

/** Runs every migration up to, then from, the one of the roles. */
async function migrationsAround(tag: string) {
  const folder = join(import.meta.dirname, "../../drizzle");
  const files = (await readdir(folder)).filter((one) => one.endsWith(".sql"));
  const at = files.sort().findIndex((one) => one.endsWith(`_${tag}.sql`));
  const run = async (db: BetterSqlite3.Database, names: string[]) => {
    for (const name of names) {
      const text = await readFile(join(folder, name), "utf8");
      for (const one of text.split("--> statement-breakpoint")) db.exec(one);
    }
  };
  return {
    before: (db: BetterSqlite3.Database) => run(db, files.slice(0, at)),
    itself: (db: BetterSqlite3.Database) => run(db, files.slice(at, at + 1)),
  };
}

test("whoever an old rule kept out of a room stays out, and the others in", async () => {
  const folder = await mkdtemp(join(tmpdir(), "felis-chief-powers-"));
  const db = new BetterSqlite3(join(folder, "test.db"));
  cleanup = () => {
    db.close();
    return rm(folder, { recursive: true, force: true });
  };
  const { before, itself } = await migrationsAround("roles");
  await before(db);
  db.pragma("foreign_keys = OFF");
  db.exec(`
    INSERT INTO workspace (id, name, icon, locale, timezone, created_at) VALUES ('w', 'W', '', 'fr', 'UTC', 0);
    INSERT INTO member (id, workspace_id, user_id, agent_id, role) VALUES
      ('leo', 'w', 'u1', NULL, 'owner'), ('lea', 'w', 'u2', NULL, 'member'),
      ('moka', 'w', NULL, 'a1', 'agent'), ('nox', 'w', NULL, 'a2', 'agent');
    INSERT INTO channel (id, workspace_id, kind, name, restricted) VALUES
      ('open', 'w', 'room', 'a', 0), ('noagents', 'w', 'room', 'b', 0), ('listed', 'w', 'room', 'c', 1);
    INSERT INTO channel_member VALUES ('listed', 'lea');
    INSERT INTO room_grant (channel_id, subject_kind, subject_id, can_view, can_write, can_upload, can_manage) VALUES
      ('open', 'member', 'nox', 1, 0, 0, 0),
      ('noagents', 'role', 'agent', 0, 1, 1, 1), ('noagents', 'member', 'moka', 1, 1, 0, 0),
      ('listed', 'member', 'nox', 1, 1, 1, 0), ('listed', 'role', 'owner', 1, 1, 1, 1);
  `);
  await itself(db);
  const rooms = db.prepare("SELECT id, restricted FROM channel ORDER BY id");
  expect(rooms.all()).toEqual([
    { id: "listed", restricted: 1 },
    { id: "noagents", restricted: 1 },
    { id: "open", restricted: 0 },
  ]);
  const inside = db.prepare(
    "SELECT channel_id || ':' || member_id AS at FROM channel_member ORDER BY at",
  );
  expect(inside.pluck().all()).toEqual([
    "listed:lea",
    "listed:leo",
    "listed:nox",
    "noagents:lea",
    "noagents:leo",
    "noagents:moka",
  ]);
  const agents = db.prepare(
    "SELECT can_write + can_upload + can_manage FROM room_grant WHERE subject_id = 'agent'",
  );
  expect(agents.pluck().get()).toBe(0);
});
