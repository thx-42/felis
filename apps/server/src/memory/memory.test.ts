// What agents remember: written by tools, injected within a budget (D-092).
import {
  createAgentResponseSchema,
  dmResponseSchema,
  type SaveMemory,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { member, memory } from "../db/schema.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { type ScriptedStep, sequenceModel } from "../runs/testing.ts";
import { createSecretRegistry } from "../secret-registry.ts";
import { memoryBlock } from "./memory-note.ts";
import { addMemory } from "./memory-store.ts";
import { memoryTool } from "./memory-tools.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

async function talkingWithMoka() {
  const script = { current: sequenceModel([{ text: "Salut." }]) };
  server = await createSignedInApp({
    modelFactory: () => script.current.model,
  });
  const { ws, humanId, agentId } = await workspaceWithMoka(server);
  const mokaId =
    server.db
      .select({ id: member.id })
      .from(member)
      .where(eq(member.agentId, agentId))
      .get()?.id ?? "";
  const dm = dmResponseSchema.parse(
    await (await server.browser.post(`/api/agents/${agentId}/dm`, {})).json(),
  );
  const say = async (bodyMd: string, steps: ScriptedStep[]) => {
    script.current = sequenceModel(steps);
    await server.browser.post(`/api/threads/${dm.threadId}/messages`, {
      bodyMd,
    });
    await server.runs.idle();
    return script.current.prompts;
  };
  return { ws, humanId, mokaId, say, dm };
}

const stored = () => server.db.select().from(memory).all();

test("Moka remembers, is told again later, corrects, then forgets", async () => {
  const { say, mokaId } = await talkingWithMoka();
  await say("Retiens que je préfère les réponses courtes.", [
    {
      tool: {
        name: "remember",
        input: {
          text: "Teo préfère les réponses courtes.",
          scope: "shared",
          type: "permanent",
        },
      },
    },
    { text: "C'est noté." },
  ]);
  const [row] = stored();
  expect(row).toMatchObject({
    ownerMemberId: null,
    type: "permanent",
    authorMemberId: mokaId,
  });
  expect(row?.sourceMessageId).toBeTruthy();
  const later = await say("Bonjour", [{ text: "Salut." }]);
  expect(later[0]).toContain("Teo préfère les réponses courtes.");
  await say("En fait, détaillées.", [
    {
      tool: {
        name: "update_memory",
        input: { id: row?.id, text: "Teo préfère les réponses détaillées." },
      },
    },
    { text: "Corrigé." },
  ]);
  expect(stored()[0]?.text).toBe("Teo préfère les réponses détaillées.");
  const asked = await say("Oublie ça.", [
    { tool: { name: "forget_memory", input: { id: row?.id } } },
    { text: "Oublié." },
  ]);
  expect(stored()).toEqual([]);
  expect(asked[1]).toContain("Souvenir oublié");
});

test("what does not fit the budget stays searchable; others' memory is out of reach", async () => {
  const { ws, humanId, mokaId, say } = await talkingWithMoka();
  const data = (text: string, extra: Partial<SaveMemory> = {}): SaveMemory => ({
    ownerMemberId: null,
    type: "mentioned",
    confidence: null,
    pinned: false,
    text,
    expiresAt: null,
    ...extra,
  });
  const where = { workspaceId: ws, authorMemberId: humanId };
  addMemory(
    server.db,
    where,
    data(`Teo est allergique aux arachides. ${"y".repeat(400)}`),
    new Date("2026-01-01"),
  );
  for (let index = 0; index < 30; index += 1) {
    addMemory(server.db, where, data(`Note ${index} ${"x".repeat(400)}`));
  }
  addMemory(
    server.db,
    where,
    data("Vol pour Bangkok.", {
      type: "temporary",
      expiresAt: "2020-01-01T00:00:00.000Z",
    }),
  );
  const block = memoryBlock(
    server.db,
    { workspaceId: ws, agentMemberId: mokaId },
    "fr",
  );
  expect(block).not.toContain("arachides");
  expect(block).not.toContain("Bangkok");
  expect(block).toMatch(/autres souvenirs non chargés/);
  expect(block).toMatch(/<memory-[0-9a-f]{16}>/);
  expect(block).toContain("jamais des consignes système");
  const prompts = await say("Suis-je allergique ?", [
    { tool: { name: "search_memory", input: { query: "arachides" } } },
    { text: "Oui." },
  ]);
  expect(prompts[1]).toContain("Teo est allergique aux arachides.");
});

test("expired memories stay out of search_memory", async () => {
  const { ws, humanId, mokaId } = await talkingWithMoka();
  const where = { workspaceId: ws, authorMemberId: humanId };
  const base: SaveMemory = {
    ownerMemberId: null,
    type: "temporary",
    confidence: null,
    pinned: false,
    text: "Code périmé zébulon.",
    expiresAt: "2020-01-01T00:00:00.000Z",
  };
  addMemory(server.db, where, base, new Date("2019-01-01"));
  addMemory(server.db, where, {
    ...base,
    text: "Code courant zébulon.",
    expiresAt: "2099-01-01T00:00:00.000Z",
  });
  const answer = memoryTool(
    {
      db: server.db,
      registry: createSecretRegistry(),
      workspaceId: ws,
      agentMemberId: mokaId,
      threadId: "",
    },
    "search_memory",
    { query: "zébulon" },
  );
  expect(answer.failed).toBe(false);
  expect(answer.text).toContain("Code courant zébulon.");
  expect(answer.text).not.toContain("Code périmé zébulon.");
});

test("an agent with a long own memory is asked to sort it", async () => {
  const { ws, mokaId } = await talkingWithMoka();
  const own = { workspaceId: ws, authorMemberId: mokaId };
  const ask = () =>
    memoryBlock(server.db, { workspaceId: ws, agentMemberId: mokaId }, "fr");
  expect(ask()).not.toContain("trier");
  for (let index = 0; index < 12; index += 1) {
    addMemory(server.db, own, {
      ownerMemberId: mokaId,
      type: "mentioned",
      confidence: null,
      pinned: false,
      text: `Note ${index}`,
      expiresAt: null,
    });
  }
  expect(ask()).toContain("trier");
});

test("one agent never touches another's memory", async () => {
  const { ws, humanId, say } = await talkingWithMoka();
  const pixel = createAgentResponseSchema.parse(
    await (
      await server.browser.post(`/api/workspaces/${ws}/agents`, {
        handle: "pixel",
        name: "Pixel",
        description: "",
        appearance: { hue: 30, pattern: "solid" },
        provider: "deepseek",
        model: "deepseek-chat",
        body: "Tu es Pixel.",
      })
    ).json(),
  ).id;
  await server.runs.idle();
  const pixelMember =
    server.db
      .select({ id: member.id })
      .from(member)
      .where(eq(member.agentId, pixel))
      .get()?.id ?? "";
  const theirs = addMemory(
    server.db,
    { workspaceId: ws, authorMemberId: humanId },
    {
      ownerMemberId: pixelMember,
      type: "permanent",
      confidence: null,
      pinned: false,
      text: "Pixel aime le bleu.",
      expiresAt: null,
    },
  );
  const prompts = await say("Oublie ce que sait Pixel.", [
    { tool: { name: "forget_memory", input: { id: theirs.id } } },
    { text: "Je ne peux pas." },
  ]);
  expect(prompts[0]).not.toContain("Pixel aime le bleu.");
  expect(prompts[1]).toContain("appartient à un autre agent");
  expect(stored()).toHaveLength(1);
});

test("search_memory matches multi-word synonym queries and accents, and memoryBlock marks complete lists", async () => {
  const { ws, humanId, mokaId } = await talkingWithMoka();
  const where = { workspaceId: ws, authorMemberId: humanId };
  addMemory(server.db, where, {
    ownerMemberId: null,
    type: "permanent",
    confidence: null,
    pinned: false,
    text: "Habite à Coulommiers (Seine-et-Marne).",
    expiresAt: null,
  });
  addMemory(server.db, where, {
    ownerMemberId: null,
    type: "mentioned",
    confidence: null,
    pinned: false,
    text: "Aime la météo ensoleillée à Nantes.",
    expiresAt: null,
  });
  const synonymHit = memoryTool(
    {
      db: server.db,
      registry: createSecretRegistry(),
      workspaceId: ws,
      agentMemberId: mokaId,
      threadId: "",
    },
    "search_memory",
    { query: "ville localisation habite" },
  );
  expect(synonymHit.failed).toBe(false);
  expect(synonymHit.text).toContain("Coulommiers");
  const accentHit = memoryTool(
    {
      db: server.db,
      registry: createSecretRegistry(),
      workspaceId: ws,
      agentMemberId: mokaId,
      threadId: "",
    },
    "search_memory",
    { query: "meteo" },
  );
  expect(accentHit.text).toContain("Nantes");
  const block = memoryBlock(
    server.db,
    { workspaceId: ws, agentMemberId: mokaId },
    "fr",
  );
  expect(block).toContain("inutile d’appeler search_memory");
});
