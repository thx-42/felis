// A personal agent follows its human everywhere, without carrying knowledge across.
import {
  agentDetailSchema,
  createAgentResponseSchema,
  dmResponseSchema,
  sidebarSchema,
  workspaceSchema,
} from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { readAgentFile, writeAgentFile } from "../agents/agent-store.ts";
import { loadAgentForUser } from "../agents/create-agent.ts";
import { readSeatFile } from "../agents/seat.ts";
import { agent, member, memory, user } from "../db/schema.ts";
import { budgets, tokensOf } from "../memory/memory-block.ts";
import { memoryBlock } from "../memory/memory-note.ts";
import { addMemory } from "../memory/memory-store.ts";
import { memoryTool } from "../memory/memory-tools.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { sequenceModel } from "../runs/testing.ts";
import { createSecretRegistry } from "../secret-registry.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

async function newWorkspace(name: string) {
  const response = await server.browser.post("/api/workspaces", {
    name,
    icon: "B",
    locale: "fr",
    timezone: "Europe/Paris",
  });
  return workspaceSchema.parse(await response.json()).id;
}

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
  const { ws: home } = await workspaceWithMoka(server);
  const before = await newWorkspace("Bureau");
  const response = await server.browser.post(`/api/workspaces/${home}/agents`, {
    personal: true,
    handle: "pixel",
    name: "Pixel",
    description: "",
    appearance: { hue: 10, pattern: "solid" },
    provider: "deepseek",
    model: "deepseek-chat",
    body: "Tu es Pixel.",
  });
  const { id } = createAgentResponseSchema.parse(await response.json());
  const after = await newWorkspace("Club");
  await server.runs.idle();
  return { home, before, after, id };
}

async function sidebarOf(workspaceId: string) {
  const response = await server.browser.get(
    `/api/workspaces/${workspaceId}/sidebar`,
  );
  return sidebarSchema.parse(await response.json());
}

test("is present in every workspace of its human, as a visitor away from home", async () => {
  const { home, before, after, id } = await setUp();
  for (const ws of [before, after]) {
    expect((await sidebarOf(ws)).members).toContainEqual(
      expect.objectContaining({ handle: "pixel", personal: true, away: true }),
    );
  }
  const atHome = (await sidebarOf(home)).members.find(
    (entry) => entry.kind === "agent" && entry.handle === "pixel",
  );
  expect(atHome).toMatchObject({ personal: true });
  expect(atHome).not.toHaveProperty("away");
  const dm = await server.browser.post(`/api/agents/${id}/dm`, {});
  const { channelId } = dmResponseSchema.parse(await dm.json());
  expect((await sidebarOf(before)).members.length).toBeGreaterThan(1);
  expect(channelId).toBeTruthy();
});

test("keeps its powers at home only", async () => {
  const { home, before, id } = await setUp();
  const [row] = server.db.select().from(agent).where(eq(agent.id, id)).all();
  const file = await readAgentFile(row?.filePath ?? "");
  await writeAgentFile(row?.filePath ?? "", {
    ...file,
    header: { ...file.header, computer: true, reportsTo: "moka" },
  });
  const there = await readSeatFile(server.db, memberIn(id, before));
  expect(there.header).not.toHaveProperty("computer");
  expect(there.header).not.toHaveProperty("reportsTo");
  expect(there.body).toContain("Tu es Pixel.");
  const here = await readSeatFile(server.db, memberIn(id, home));
  expect(here.header.computer).toBe(true);
});

test("takes its private memories with it, and nothing read in a workspace", async () => {
  const { home, before, id } = await setUp();
  await server.browser.post(`/api/agents/${id}/dm`, {});
  const atHome = memberIn(id, home);
  const away = memberIn(id, before);
  const keep = (workspaceId: string, owner: string | null, text: string) =>
    addMemory(
      server.db,
      { workspaceId, authorMemberId: owner ?? atHome },
      {
        ownerMemberId: owner,
        type: "permanent",
        confidence: null,
        pinned: false,
        text,
        expiresAt: null,
      },
    );
  keep(home, atHome, "Aime le thé.");
  keep(home, null, "Secret du premier workspace.");
  keep(before, away, "Lu au bureau.");
  const there = memoryBlock(
    server.db,
    { workspaceId: before, agentMemberId: away },
    "fr",
  );
  expect(there).toContain("Aime le thé.");
  expect(there).toContain("Lu au bureau.");
  expect(there).not.toContain("Secret du premier workspace.");
  const inPrivate = memoryBlock(
    server.db,
    { workspaceId: home, agentMemberId: atHome, outside: true },
    "fr",
  );
  expect(inPrivate).not.toContain("Lu au bureau.");
  expect(inPrivate).not.toContain("Secret du premier workspace.");
});

test("brought memories stay live and fit the search budget", async () => {
  const { home, before, id } = await setUp();
  await server.browser.post(`/api/agents/${id}/dm`, {});
  const atHome = memberIn(id, home);
  const away = memberIn(id, before);
  const keep = (
    text: string,
    at: Date,
    extra: { type?: "permanent" | "temporary"; expiresAt?: string } = {},
  ) =>
    addMemory(
      server.db,
      { workspaceId: home, authorMemberId: atHome },
      {
        ownerMemberId: atHome,
        type: extra.type ?? "permanent",
        confidence: null,
        pinned: false,
        text,
        expiresAt: extra.expiresAt ?? null,
      },
      at,
    );
  // The private DM is where a personal agent's own memories travel.
  keep("Expiré zébulon.", new Date("2019-01-01"), {
    type: "temporary",
    expiresAt: "2020-01-01T00:00:00.000Z",
  });
  for (let index = 0; index < 30; index += 1) {
    keep(
      `Note zébulon ${index} ${"x".repeat(150)}`,
      new Date(Date.UTC(2026, 0, 1, 0, index)),
    );
  }
  const answer = memoryTool(
    {
      db: server.db,
      registry: createSecretRegistry(),
      workspaceId: before,
      agentMemberId: away,
      threadId: "missing",
    },
    "search_memory",
    { query: "zébulon" },
  );
  expect(answer.failed).toBe(false);
  expect(answer.text).not.toContain("Expiré zébulon.");
  expect(tokensOf(answer.text)).toBeLessThanOrEqual(budgets.search);
  expect(answer.text).not.toContain("Note zébulon 0 ");
  expect(answer.text).toContain("Note zébulon 29 ");
});

test("keeps as its own what it saves as shared from its private conversation", async () => {
  const { home, id } = await setUp();
  const dm = await server.browser.post(`/api/agents/${id}/dm`, {});
  const { threadId } = dmResponseSchema.parse(await dm.json());
  const answer = memoryTool(
    {
      db: server.db,
      registry: createSecretRegistry(),
      workspaceId: home,
      agentMemberId: memberIn(id, home),
      threadId,
    },
    "remember",
    { scope: "shared", type: "permanent", text: "Aime le café." },
  );
  expect(answer.failed).toBe(false);
  expect(server.db.select().from(memory).all()).toMatchObject([
    { ownerMemberId: memberIn(id, home), travels: true },
  ]);
});

test("is its human's alone outside the rooms", async () => {
  const { home, id } = await setUp();
  server.db
    .insert(user)
    .values({
      id: "lea",
      name: "Léa",
      email: "lea@example.test",
      handle: "lea",
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .run();
  server.db
    .insert(member)
    .values({
      id: "lea-seat",
      workspaceId: home,
      userId: "lea",
      role: "member",
    })
    .run();
  expect(() => loadAgentForUser(server.db, "lea", id)).toThrow();
});

test("answers in another workspace with the provider of its home", async () => {
  const prompts = sequenceModel([{ text: "Bonjour le bureau." }]);
  server = await createSignedInApp({ modelFactory: () => prompts.model });
  const { ws: home } = await workspaceWithMoka(server);
  await server.browser.post(`/api/workspaces/${home}/agents`, {
    personal: true,
    handle: "pixel",
    name: "Pixel",
    description: "",
    appearance: { hue: 10, pattern: "solid" },
    provider: "deepseek",
    model: "deepseek-chat",
    body: "Tu es Pixel.",
  });
  const other = await newWorkspace("Bureau");
  const pixel = (await sidebarOf(other)).members.find(
    (entry) => entry.kind === "agent",
  );
  const created = await server.browser.post(`/api/workspaces/${other}/rooms`, {
    name: "salle",
    categoryId: null,
    principalAgentMemberId: pixel?.id,
  });
  const room = (await sidebarOf(other)).rooms.find((r) => r.name === "salle");
  expect(created.status).toBe(201);
  await server.browser.post(`/api/threads/${room?.mainThreadId}/messages`, {
    bodyMd: "@pixel bonjour",
  });
  await server.runs.idle();
  const state = await server.browser.get(
    `/api/threads/${room?.mainThreadId}/messages`,
  );
  expect(await state.text()).toContain("Bonjour le bureau.");
});

test("its settings name the owner and carry the answers-others choice", async () => {
  const { id } = await setUp();
  const read = async () =>
    agentDetailSchema.parse(
      await (await server.browser.get(`/api/agents/${id}`)).json(),
    );
  expect((await read()).personal).toMatchObject({ answersOthers: true });
  expect((await read()).personal?.owner.handle).toBeTruthy();
  const put = await server.browser.get(`/api/agents/${id}/answers-others`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ answersOthers: false }),
  });
  expect(put.status).toBe(204);
  expect((await read()).personal?.answersOthers).toBe(false);
});
