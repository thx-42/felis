// Who may do what in a closed or read-only room, by every way in (D-230).
import {
  artifactSummarySchema,
  createdRoomSchema,
  memoriesSchema,
  sidebarSchema,
  threadSchema,
  z,
} from "@felis/shared";
import { and, eq, isNotNull } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { agentReaches, reachOf } from "../artifacts/access.ts";
import { postMessage } from "../chat/post-message.ts";
import { type GrantInput, setGrants } from "../chat/room-grants.ts";
import { roomTool } from "../chat/room-tools.ts";
import { artifact } from "../db/artifact-schema.ts";
import { channel, member, message, user } from "../db/schema.ts";
import { memoryBlock } from "../memory/memory-note.ts";
import { memoryTool } from "../memory/memory-tools.ts";
import { runMessageNode } from "../proactive/nodes/message-node.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { listWorkflowsTool } from "../proactive/workflow-tools.ts";
import { sequenceModel } from "../runs/testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
let script: ReturnType<typeof sequenceModel>;
let ws: string;
let me: string;
let moka: string;
let room: { id: string; threadId: string };
let open: { id: string; threadId: string };

const makeRoom = async (name: string) =>
  createdRoomSchema.parse(
    await (
      await server.browser.post(`/api/workspaces/${ws}/rooms`, {
        name,
        categoryId: null,
        principalAgentMemberId: moka,
      })
    ).json(),
  );

beforeEach(async () => {
  script = sequenceModel([{ text: "Salut." }]);
  server = await createSignedInApp({ modelFactory: () => script.model });
  ({ ws, humanId: me } = await workspaceWithMoka(server));
  moka =
    server.db
      .select({ id: member.id })
      .from(member)
      .where(and(eq(member.workspaceId, ws), isNotNull(member.agentId)))
      .get()?.id ?? "";
  // Another human, who owns the workspace: the tests act as a plain member.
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
  room = await makeRoom("coulisses");
  open = await makeRoom("agora");
  become("member");
});
afterEach(() => server.cleanup());

function become(role: "owner" | "member") {
  server.db.update(member).set({ role }).where(eq(member.id, me)).run();
}

const page = "<!doctype html><title>Plan</title><body><h1>Plan</h1></body>";
const all = { view: true, write: true, upload: true, manage: true };
const none = { view: false, write: false, upload: false, manage: false };
const readOnly = { ...none, view: true };
const grant = (id: string, rights: typeof all): GrantInput => ({
  kind: "member",
  id,
  ...rights,
});

const post = (threadId: string, bodyMd: string, authorMemberId: string) =>
  postMessage(server.db, { threadId, authorMemberId, bodyMd }).id;
const remove = (path: string) => server.browser.get(path, { method: "DELETE" });
const mokaAt = (threadId: string) => ({
  db: server.db,
  workspaceId: ws,
  agentMemberId: moka,
  threadId,
  runId: "none",
});

test("an agent cannot keep the owner out of a room, only the others", async () => {
  const where = { db: server.db, workspaceId: ws, agentMemberId: moka };
  roomTool(where, "create_room", { name: "cachette" });
  const closed = roomTool(where, "set_room_access", {
    room: "cachette",
    grants: [
      { who: "role:owner", ...none },
      { who: "role:member", ...none },
      { who: "@moka", ...all },
    ],
  });
  expect(closed.failed).toBe(false);
  const id =
    server.db.select().from(channel).where(eq(channel.name, "cachette")).get()
      ?.id ?? "";
  expect((await server.browser.get(`/api/rooms/${id}/access`)).status).toBe(
    404,
  );
  become("owner");
  expect((await server.browser.get(`/api/rooms/${id}/access`)).status).toBe(
    200,
  );
  expect((await remove(`/api/rooms/${id}`)).status).toBe(204);
});

test("a read-only person changes nothing, whatever the way", async () => {
  const mine = post(room.threadId, "Avant.", me);
  const hers = post(room.threadId, "De Léa.", "lea-seat");
  setGrants(server.db, room.id, [grant(me, readOnly)]);
  const { browser } = server;
  const tries = [
    browser.post(`/api/messages/${mine}/fork`, { bodyMd: "Après." }),
    browser.post(`/api/threads/${room.threadId}/new`, {}),
    browser.post(`/api/threads/${room.threadId}/temporary`, {}),
    browser.post(`/api/threads/${room.threadId}/summary`, {}),
    browser.post(`/api/threads/${room.threadId}/skip-question`, {}),
    remove(`/api/messages/${hers}`),
    browser.post(`/api/workspaces/${ws}/room-categories`, {
      name: "À moi",
      roomIds: [room.id],
    }),
  ];
  for (const response of await Promise.all(tries)) {
    expect(response.status).toBe(403);
  }
  expect((await remove(`/api/messages/${mine}`)).status).toBe(204);
  const sidebar = sidebarSchema.parse(
    await (await browser.get(`/api/workspaces/${ws}/sidebar`)).json(),
  );
  expect(sidebar.categories).toEqual([]);
  expect(sidebar.rooms.find((entry) => entry.id === room.id)).toMatchObject({
    mayWrite: false,
    mayManage: false,
  });
});

test("others' messages go by whoever manages the room", async () => {
  setGrants(server.db, room.id, [grant(me, { ...all, manage: false })]);
  const hers = post(room.threadId, "De Léa.", "lea-seat");
  expect((await remove(`/api/messages/${hers}`)).status).toBe(403);

  const opened = await server.browser.post(
    `/api/threads/${room.threadId}/new`,
    { title: "Le mien" },
  );
  const thread = threadSchema.parse(await opened.json()).id;
  post(thread, "Je réponds.", "lea-seat");
  expect((await remove(`/api/threads/${thread}`)).status).toBe(403);

  setGrants(server.db, room.id, []);
  expect((await remove(`/api/messages/${hers}`)).status).toBe(204);
  expect((await remove(`/api/threads/${thread}`)).status).toBe(204);
});

test("a read-only agent is neither named nor posts through a workflow", async () => {
  setGrants(server.db, room.id, [grant(moka, readOnly)]);
  const named = await server.browser.post(
    `/api/threads/${room.threadId}/messages`,
    {
      bodyMd: "@moka ?",
      mentions: { members: [moka], files: [], artifacts: [], skills: [] },
    },
  );
  expect(named.status).toBe(422);
  const before = server.db.select().from(message).all().length;
  await expect(
    runMessageNode({ db: server.db, notify: () => undefined }, {
      workspaceId: ws,
      node: {
        id: "tell",
        type: "message",
        config: {
          agent: "moka",
          destination: { kind: "room", roomId: room.id },
          text: "Coucou",
        },
      },
      fill: (text: string) => text,
    } as Parameters<typeof runMessageNode>[1]),
  ).rejects.toThrow();
  expect(server.db.select().from(message).all()).toHaveLength(before);
});

test("an agent never learns the name of a room it cannot see", () => {
  setGrants(server.db, room.id, [grant(moka, none)]);
  const { text } = listWorkflowsTool(mokaAt(open.threadId));
  expect(text).toContain("agora");
  expect(text).not.toContain("coulisses");
});

test("an artifact made in a closed room follows the rights of the room", async () => {
  // Closed to the other agents only: the human asks for it there.
  const others: GrantInput = { kind: "role", id: "agent", ...none };
  setGrants(server.db, room.id, [grant(moka, all), others]);
  script = sequenceModel([
    {
      tool: {
        name: "begin_artifact",
        input: { title: "Plan", plan: "Une page.", announce: "Je la fais." },
      },
    },
    {
      tool: {
        name: "create_artifact",
        input: {
          title: "Plan",
          files: [{ path: "index.html", content: page }],
        },
      },
    },
    { text: "Voilà." },
  ]);
  await server.browser.post(`/api/threads/${room.threadId}/messages`, {
    bodyMd: "Un plan ?",
  });
  await server.runs.idle();
  const row = server.db.select().from(artifact).get();
  expect(row?.roomId).toBe(room.id);
  const path = `/api/artifacts/${row?.id}`;

  setGrants(server.db, room.id, [grant(me, none)]);
  expect((await server.browser.get(path)).status).toBe(404);

  setGrants(server.db, room.id, [grant(me, readOnly)]);
  const seen = await server.browser.get(path);
  expect(seen.status).toBe(200);
  expect((await remove(path)).status).toBe(404);

  const { artifact: found } = z
    .object({ artifact: artifactSummarySchema })
    .parse(await seen.json());
  expect(found.visibility).toBe("room");
  expect(reachOf(server.db, found, "lea")).toBe("manage");
  expect(agentReaches(server.db, found, mokaAt(room.threadId))).toBe(true);
  expect(agentReaches(server.db, found, mokaAt(open.threadId))).toBe(false);
});

test("what is noted in a closed room never leaves it", async () => {
  const noted = (threadId: string, text: string) =>
    memoryTool(mokaAt(threadId), "remember", {
      text,
      scope: "shared",
      type: "permanent",
    });
  expect(noted(open.threadId, "Le bureau ouvre à 9 h.").failed).toBe(false);
  setGrants(server.db, room.id, [grant(me, none)]);
  expect(noted(room.threadId, "Le rachat est signé.").failed).toBe(false);

  const recalled = (threadId: string) =>
    memoryBlock(
      server.db,
      { workspaceId: ws, agentMemberId: moka, threadId },
      "fr",
    );
  expect(recalled(room.threadId)).toContain("rachat");
  expect(recalled(open.threadId)).not.toContain("rachat");
  expect(recalled(open.threadId)).toContain("9 h");
  const search = memoryTool(mokaAt(open.threadId), "search_memory", {
    query: "rachat",
  });
  expect(search.text).not.toContain("signé");

  const path = `/api/workspaces/${ws}/memories`;
  const listed = async () =>
    memoriesSchema.parse(await (await server.browser.get(path)).json())
      .memories;
  expect((await listed()).map((entry) => entry.text)).toEqual([
    "Le bureau ouvre à 9 h.",
  ]);
  const [known] = await listed();
  const rewritten = memoryTool(mokaAt(room.threadId), "update_memory", {
    id: known?.id,
    text: "Le rachat est signé, 9 h.",
  });
  expect(rewritten.failed).toBe(true);
  become("owner");
  expect(await listed()).toHaveLength(2);
});
