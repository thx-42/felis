// A personal agent's short memory is independent of workspaces and private to its owner (D-290).
import {
  createAgentResponseSchema,
  dmResponseSchema,
  memoriesSchema,
  memorySchema,
  sidebarSchema,
  workspaceSchema,
} from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { member, user } from "../db/schema.ts";
import { memoryBlock } from "../memory/memory-note.ts";
import { addMemory } from "../memory/memory-store.ts";
import { memoryTool } from "../memory/memory-tools.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { createJob } from "../runs/job.ts";
import { sequenceModel } from "../runs/testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

function memberIn(agentId: string, workspaceId: string): string {
  const row = server.db
    .select({ id: member.id })
    .from(member)
    .where(
      and(eq(member.agentId, agentId), eq(member.workspaceId, workspaceId)),
    )
    .get();
  if (!row) throw new Error("no seat");
  return row.id;
}

async function setUp() {
  server = await createSignedInApp({
    modelFactory: () => sequenceModel([{ text: "Salut." }]).model,
  });
  const { ws: home, agentId: mokaId } = await workspaceWithMoka(server);
  const pixelRes = await server.browser.post(`/api/workspaces/${home}/agents`, {
    personal: true,
    handle: "pixel",
    name: "Pixel",
    description: "",
    appearance: { hue: 10, pattern: "solid" },
    provider: "deepseek",
    model: "deepseek-chat",
    body: "Tu es Pixel.",
  });
  const { id: pixelId } = createAgentResponseSchema.parse(
    await pixelRes.json(),
  );
  const other = workspaceSchema.parse(
    await (
      await server.browser.post("/api/workspaces", {
        name: "Bureau",
        icon: "B",
        locale: "fr",
        timezone: "Europe/Paris",
      })
    ).json(),
  ).id;
  const dm = dmResponseSchema.parse(
    await (await server.browser.post(`/api/agents/${pixelId}/dm`, {})).json(),
  );
  const ownerId = server.db.select({ id: user.id }).from(user).get()?.id ?? "";
  return { home, other, mokaId, pixelId, dmThreadId: dm.threadId, ownerId };
}

async function firstRoomThread(workspaceId: string): Promise<string> {
  const sidebar = sidebarSchema.parse(
    await (
      await server.browser.get(`/api/workspaces/${workspaceId}/sidebar`)
    ).json(),
  );
  return sidebar.rooms[0]?.mainThreadId ?? "";
}

test("personal memory API works independently of workspaces and travels for owner only", async () => {
  const { home, other, mokaId, pixelId, dmThreadId, ownerId } = await setUp();
  const atHome = memberIn(pixelId, home);
  const away = memberIn(pixelId, other);
  const base = `/api/agents/${pixelId}/memories`;

  expect(
    (await server.browser.get(`/api/agents/${mokaId}/memories`)).status,
  ).toBe(404);
  const created = memorySchema.parse(
    await (
      await server.browser.post(base, {
        ownerMemberId: null,
        type: "permanent",
        text: "Préfère les résumés en trois points.",
      })
    ).json(),
  );

  // `person` scope in private DM also becomes portable personal memory.
  const dmRun = createJob(server.db, dmThreadId, atHome, ownerId);
  const where = {
    db: server.db,
    workspaceId: home,
    agentMemberId: atHome,
    threadId: dmThreadId,
    runId: dmRun.runId,
  };
  expect(
    memoryTool(where, "remember", {
      scope: "person",
      type: "permanent",
      text: "Boit du matcha le matin.",
    }).failed,
  ).toBe(false);

  const listed = memoriesSchema.parse(
    await (await server.browser.get(base)).json(),
  );
  expect(listed.memories.map((m) => m.text)).toEqual(
    expect.arrayContaining([
      "Préfère les résumés en trois points.",
      "Boit du matcha le matin.",
    ]),
  );

  const roomThread = await firstRoomThread(other);
  const ownerRun = createJob(server.db, roomThread, away, ownerId);
  const strangerRun = createJob(server.db, roomThread, away, "stranger");
  const ownerBlock = memoryBlock(server.db, ownerRun, "fr");
  expect(ownerBlock).toContain("Préfère les résumés en trois points.");
  expect(ownerBlock).toContain("Boit du matcha le matin.");
  expect(memoryBlock(server.db, strangerRun, "fr")).not.toContain("matcha");

  const updated = await server.browser.get(`${base}/${created.id}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      ownerMemberId: null,
      type: "permanent",
      text: "Préfère les résumés en deux points.",
      pinned: true,
    }),
  });
  expect(updated.status).toBe(200);
});

test("owner run may forget a brought memory away from home, stranger cannot", async () => {
  const { other, pixelId, ownerId } = await setUp();
  const away = memberIn(pixelId, other);
  const base = `/api/agents/${pixelId}/memories`;
  const created = memorySchema.parse(
    await (
      await server.browser.post(base, {
        ownerMemberId: null,
        type: "permanent",
        text: "Souvenir voyageur à oublier.",
      })
    ).json(),
  );
  const sidebar = sidebarSchema.parse(
    await (await server.browser.get(`/api/workspaces/${other}/sidebar`)).json(),
  );
  const roomThread = sidebar.rooms[0]?.mainThreadId ?? "";
  const ownerRun = createJob(server.db, roomThread, away, ownerId);
  const strangerRun = createJob(server.db, roomThread, away, "stranger");

  expect(() =>
    memoryTool(
      {
        db: server.db,
        workspaceId: other,
        agentMemberId: away,
        threadId: roomThread,
        runId: strangerRun.runId,
      },
      "forget_memory",
      { id: created.id },
    ),
  ).toThrow();

  expect(
    memoryTool(
      {
        db: server.db,
        workspaceId: other,
        agentMemberId: away,
        threadId: roomThread,
        runId: ownerRun.runId,
      },
      "forget_memory",
      { id: created.id },
    ).failed,
  ).toBe(false);

  const after = memoriesSchema.parse(
    await (await server.browser.get(base)).json(),
  );
  expect(after.memories.map((m) => m.id)).not.toContain(created.id);
});

test("home memories that do not travel still show and can be edited by the owner", async () => {
  const { home, pixelId, dmThreadId, ownerId } = await setUp();
  const atHome = memberIn(pixelId, home);
  const legacy = addMemory(
    server.db,
    {
      workspaceId: home,
      authorMemberId: atHome,
      sourceThreadId: dmThreadId,
      aboutUserId: ownerId,
    },
    {
      ownerMemberId: atHome,
      type: "permanent",
      confidence: null,
      pinned: false,
      text: "Préfère qu'on lui parle sans façons.",
      expiresAt: null,
    },
  );
  expect(legacy.travels).toBe(false);
  const base = `/api/agents/${pixelId}/memories`;
  const listed = memoriesSchema.parse(
    await (await server.browser.get(base)).json(),
  );
  expect(listed.memories.map((memory) => memory.id)).toContain(legacy.id);

  const updated = await server.browser.get(`${base}/${legacy.id}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      ownerMemberId: null,
      type: "permanent",
      text: "Préfère un ton posé.",
    }),
  });
  expect(updated.status).toBe(200);
  const removed = await server.browser.get(`${base}/${legacy.id}`, {
    method: "DELETE",
  });
  expect(removed.status).toBe(204);
});

test("another human in the home workspace cannot read or edit personal memories or library", async () => {
  const { home, pixelId } = await setUp();
  const atHome = memberIn(pixelId, home);
  const mem = memorySchema.parse(
    await (
      await server.browser.post(`/api/agents/${pixelId}/memories`, {
        ownerMemberId: null,
        type: "permanent",
        text: "Secret perso du propriétaire.",
      })
    ).json(),
  );
  await server.browser.get(`/api/agents/${pixelId}/library/note?path=Prive`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      body: "Note privée du propriétaire.",
      create: true,
    }),
  });

  const lea = await server.signInSecondAccount();
  const leaId = server.db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.handle, "lea"))
    .get()?.id;
  if (!leaId) throw new Error("missing lea");
  server.db
    .insert(member)
    .values({
      id: "lea-home",
      workspaceId: home,
      userId: leaId,
      role: "member",
    })
    .run();

  expect((await lea.get(`/api/agents/${pixelId}/memories`)).status).toBe(404);
  expect((await lea.get(`/api/agents/${pixelId}/library/notes`)).status).toBe(
    404,
  );
  const wsMem = memoriesSchema.parse(
    await (
      await lea.get(`/api/workspaces/${home}/memories?owner=${atHome}`)
    ).json(),
  );
  expect(wsMem.memories.map((m) => m.id)).not.toContain(mem.id);
  expect(
    (
      await lea.get(`/api/workspaces/${home}/memories/${mem.id}`, {
        method: "DELETE",
      })
    ).status,
  ).toBe(404);
});
