// Roles common to humans and agents: who may give, change and lock what (D-244).
import {
  createAgentResponseSchema,
  createdRoomSchema,
  type RoleBook,
  roleBookSchema,
  roomSettingsSchema,
  sidebarSchema,
} from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { rightsOf } from "../chat/access.ts";
import { channel, member, user } from "../db/schema.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { roleTool } from "../roles/role-tools.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
let ws: string;
let me: string;
const seats: Record<string, string> = {};

const call = async (method: string, path: string, body?: unknown) =>
  server.browser.get(`/api/workspaces/${ws}/roles${path}`, {
    method,
    headers: { "content-type": "application/json" },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
const book = async (response?: Response): Promise<RoleBook> =>
  roleBookSchema.parse(await (response ?? (await call("GET", ""))).json());
const named = async (name: string) => {
  const found = (await book()).roles.find((role) => role.name === name);
  if (!found) throw new Error(`no role ${name}`);
  return found;
};
/** A role, the lowest yet, with its members and rights. */
const role = async (name: string, memberIds: string[], rights?: object) => {
  const made = await call("POST", "", { name, color: "green", memberIds });
  expect(made.status).toBe(200);
  const { id } = await named(name);
  if (rights) await call("PATCH", `/${id}`, { rights });
  return id;
};
const become = (as: "owner" | "member") =>
  server.db.update(member).set({ role: as }).where(eq(member.id, me)).run();

beforeEach(async () => {
  server = await createSignedInApp();
  ({ ws, humanId: me } = await workspaceWithMoka(server));
  for (const handle of ["nox", "sora"]) {
    createAgentResponseSchema.parse(
      await (
        await server.browser.post(`/api/workspaces/${ws}/agents`, {
          handle,
          name: handle,
          description: "",
          appearance: { hue: 30, pattern: "solid" },
          provider: "deepseek",
          model: "deepseek-chat",
          body: "Tu es là.",
        })
      ).json(),
    );
  }
  const sidebar = sidebarSchema.parse(
    await (await server.browser.get(`/api/workspaces/${ws}/sidebar`)).json(),
  );
  for (const one of sidebar.members) seats[one.handle] = one.id;
  const at = new Date();
  server.db
    .insert(user)
    .values({
      id: "lea",
      name: "Léa",
      email: "lea@example.test",
      handle: "lea",
      createdAt: at,
      updatedAt: at,
    })
    .run();
  server.db
    .insert(member)
    .values({ id: "lea-seat", workspaceId: ws, userId: "lea", role: "owner" })
    .run();
});
afterEach(() => server.cleanup());

test("one gives only roles below one's own, to members below, without a right one lacks", async () => {
  const boss = await role("Chefs", [me], { roles: true, agents: true });
  const low = await role("Dev", [], { agents: true });
  const strong = await role("Salons", [], { rooms: true });
  const peer = await role("Invités", [seats.sora ?? ""]);
  become("member");
  const give = (id: string, who: string) =>
    call("PUT", `/${id}/members/${who}`).then((answer) => answer.status);
  expect(await give(low, seats.nox ?? "")).toBe(200);
  expect(await give(low, me)).toBe(403); // never oneself
  expect(await give(boss, seats.nox ?? "")).toBe(403); // nor one's own rank
  expect(await give(strong, seats.nox ?? "")).toBe(403); // a right one lacks
  expect(await give(low, "lea-seat")).toBe(403); // the owner is above all
  expect((await call("PATCH", `/${boss}`, { name: "Rois" })).status).toBe(403);
  const raised = await call("POST", `/${peer}/move`, { beforeId: boss });
  expect(raised.status).toBe(403);
  const moved = await call("POST", `/${peer}/move`, { beforeId: low });
  expect((await book(moved)).roles.map((one) => one.name)).toEqual([
    "Chefs",
    "Invités",
    "Dev",
    "Salons",
  ]);
  const rights = { rights: { rooms: true } };
  expect((await call("PATCH", `/${low}`, rights)).status).toBe(403);
});

test("without the right, one changes neither roles, agents nor the workspace", async () => {
  const low = await role("Dev", []);
  become("member");
  expect((await call("POST", "", { name: "X", color: "red" })).status).toBe(
    403,
  );
  expect((await call("PUT", `/${low}/members/${seats.nox}`)).status).toBe(403);
  const patch = (path: string, body: unknown, method = "PATCH") =>
    server.browser.get(path, {
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  const identity = { name: "Autre", locale: "fr", timezone: "Europe/Paris" };
  expect((await patch(`/api/workspaces/${ws}`, identity)).status).toBe(403);
  const provider = { preset: "deepseek", apiKey: "sk-x" };
  const created = await server.browser.post(
    `/api/workspaces/${ws}/providers`,
    provider,
  );
  expect(created.status).toBe(403);
  become("owner");
  expect((await patch(`/api/workspaces/${ws}`, identity)).status).toBe(200);
});

test("a role becomes a team with a chief, one team per agent, and back", async () => {
  const { nox = "", sora = "", moka = "" } = seats;
  const dev = await role("Dev", [nox, sora, me]);
  const made = await book(await call("PATCH", `/${dev}`, { team: true }));
  expect(made.roles[0]).toMatchObject({
    team: true,
    chiefMemberId: [nox, sora].sort()[0],
    chiefMay: { create: "ask", update: "ask", delete: "ask" },
  });
  expect(made.roles[0]?.memberIds).toHaveLength(3);
  // Another team takes its agent away from the first.
  const art = await role("Art", [moka]);
  await call("PATCH", `/${art}`, { team: true });
  await call("PUT", `/${art}/members/${sora}`);
  expect((await named("Dev")).memberIds).not.toContain(sora);
  expect((await named("Art")).memberIds).toContain(sora);
  const plain = await book(await call("PATCH", `/${dev}`, { team: false }));
  expect(plain.roles[0]).toMatchObject({ team: false, chiefMemberId: null });
  expect(plain.roles[0]?.memberIds.sort()).toEqual([nox, me].sort());
});

test("a locked team moves nobody in or out, and only the owner opens it", async () => {
  const { nox = "", sora = "" } = seats;
  await role("Chefs", [me], { roles: true, agents: true });
  const dev = await role("Dev", [nox]);
  const other = await role("Autre", []);
  await call("PATCH", `/${dev}`, { team: true, locked: true });
  const tries = [
    call("PUT", `/${dev}/members/${sora}`),
    call("DELETE", `/${dev}/members/${nox}`),
    call("PUT", `/${other}/members/${nox}`),
    call("PATCH", `/${dev}`, { name: "Autrement" }),
    call("DELETE", `/${dev}`),
  ];
  for (const answer of await Promise.all(tries))
    expect(answer.status).toBe(403);
  const org = await server.browser.get(
    `/api/workspaces/${ws}/org/places/${nox}`,
    {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ reportsTo: null, groupId: null }),
    },
  );
  expect(org.status).toBe(403);
  become("member");
  expect((await call("PATCH", `/${dev}`, { locked: false })).status).toBe(403);
  become("owner");
  expect((await call("PATCH", `/${dev}`, { locked: false })).status).toBe(200);
  // A team keeps a chief: its last agent leaves only once another is there.
  expect((await call("DELETE", `/${dev}/members/${nox}`)).status).toBe(400);
  expect((await call("PUT", `/${dev}/members/${sora}`)).status).toBe(200);
  expect((await call("DELETE", `/${dev}/members/${nox}`)).status).toBe(200);
});

test("a role opens a private room, its rights add up, and a member's own rule wins", async () => {
  const { nox = "", sora = "", moka = "" } = seats;
  const dev = await role("Dev", [nox, sora]);
  const mods = await role("Modération", [nox]);
  const room = createdRoomSchema.parse(
    await (
      await server.browser.post(`/api/workspaces/${ws}/rooms`, {
        name: "coulisses",
        categoryId: null,
        principalAgentMemberId: moka,
      })
    ).json(),
  ).id;
  const path = `/api/rooms/${room}/settings`;
  const put = (body: unknown) =>
    server.browser.get(path, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  const none = { write: false, upload: false, manage: false };
  const base = roomSettingsSchema.parse(
    await (await server.browser.get(path)).json(),
  );
  const change = {
    ...base,
    principal: { kind: "agent" as const, id: sora },
    entry: { memberIds: [], roleIds: [dev] },
    grants: [
      { kind: "group" as const, id: dev, ...none, write: true },
      { kind: "group" as const, id: mods, ...none, manage: true },
    ],
  };
  expect((await put(change)).status).toBe(204);
  const rights = (id: string) => {
    const row = server.db
      .select()
      .from(channel)
      .where(and(eq(channel.id, room)))
      .get();
    return row ? rightsOf(server.db, row, id) : undefined;
  };
  const sees = { view: true, upload: false };
  expect(rights(nox)).toEqual({ ...sees, write: true, manage: true });
  expect(rights(sora)).toEqual({ ...sees, write: true, manage: false });
  expect(rights(moka)?.view).toBe(false);
  // The answering agent must be able to write there.
  const mute = { kind: "member" as const, id: sora, ...none };
  const refused = await put({ ...change, grants: [...change.grants, mute] });
  expect(refused.status).toBe(400);
  expect(rights(sora)?.write).toBe(true);
  // Leaving the role closes the room again.
  await call("DELETE", `/${dev}/members/${nox}`);
  expect(rights(nox)?.view).toBe(false);
});

test("setting a team's chief powers needs the agents right", async () => {
  const { nox = "" } = seats;
  await role("Chefs", [me], { roles: true });
  const dev = await role("Dev", [nox]);
  become("member");
  expect((await call("PATCH", `/${dev}`, { team: true })).status).toBe(200);
  const chiefMay = { create: "alone", update: "alone", delete: "alone" };
  expect((await call("PATCH", `/${dev}`, { chiefMay })).status).toBe(403);
  expect((await named("Dev")).chiefMay).toMatchObject({
    create: "ask",
    update: "ask",
    delete: "ask",
  });
});

test("one moves no peer in the org chart", async () => {
  const { nox = "", sora = "" } = seats;
  await role("Chefs", [me, sora], { roles: true });
  become("member");
  const response = await server.browser.get(
    `/api/workspaces/${ws}/org/places/${sora}`,
    {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ reportsTo: nox, groupId: null }),
    },
  );
  expect(response.status).toBe(403);
});

test("an agent whose role manages roles gives those below, to those below", async () => {
  const { nox = "", sora = "" } = seats;
  await role("Chefs", [nox], { roles: true });
  await role("Dev", []);
  const where = { db: server.db, workspaceId: ws, agentMemberId: nox };
  const tool = (who: string, name: string, held = true) =>
    roleTool(where, { who, role: name, held }).failed;
  expect(tool("@sora", "dev")).toBe(false);
  expect((await named("Dev")).memberIds).toEqual([sora]);
  expect(tool("@nox", "Dev")).toBe(true);
  expect(tool("@sora", "Chefs")).toBe(true);
  expect(tool("@sora", "Dev", false)).toBe(false);
  expect((await named("Dev")).memberIds).toEqual([]);
});
