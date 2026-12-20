// A personal agent serves its owner; for anyone else, however relayed, it is a visitor.
import { createAgentResponseSchema, dmResponseSchema } from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test, vi } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { newId } from "../db/id.ts";
import { agent, channel, member, memory, user } from "../db/schema.ts";
import { insertThread } from "../gateway/conversation.ts";
import { memoryBlock } from "../memory/memory-note.ts";
import { memoryTool } from "../memory/memory-tools.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { createJob } from "../runs/job.ts";
import type { Peers } from "../runs/peers.ts";
import { sequenceModel } from "../runs/testing.ts";
import { createSecretRegistry } from "../secret-registry.ts";
import { readAgentFile, writeAgentFile } from "./agent-store.ts";
import { messageAgentTool } from "./message-agent.ts";
import { actsForOwner, mayAnswer, seatFileFor } from "./personal-guard.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

const memberOf = (handle: string) =>
  server.db
    .select({ id: member.id, workspaceId: member.workspaceId })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(eq(agent.handle, handle))
    .get() ?? { id: "", workspaceId: "" };

async function setUp() {
  server = await createSignedInApp({
    modelFactory: () => sequenceModel([{ text: "Salut." }]).model,
  });
  const { ws, agentId: mokaId } = await workspaceWithMoka(server);
  const created = createAgentResponseSchema.parse(
    await (
      await server.browser.post(`/api/workspaces/${ws}/agents`, {
        personal: true,
        handle: "pixel",
        name: "Pixel",
        description: "",
        appearance: { hue: 10, pattern: "solid" },
        provider: "deepseek",
        model: "deepseek-chat",
        body: "Tu es Pixel.",
      })
    ).json(),
  );
  const row = server.db
    .select({ path: agent.filePath })
    .from(agent)
    .where(eq(agent.id, created.id))
    .get();
  const file = await readAgentFile(row?.path ?? "");
  await writeAgentFile(row?.path ?? "", {
    ...file,
    header: { ...file.header, computer: true },
  });
  const salon = dmResponseSchema.parse(
    await (await server.browser.post(`/api/agents/${mokaId}/dm`, {})).json(),
  ).threadId;
  const own = dmResponseSchema.parse(
    await (
      await server.browser.post(`/api/agents/${created.id}/dm`, {})
    ).json(),
  ).threadId;
  const owner = server.db.select({ id: user.id }).from(user).get()?.id ?? "";
  return {
    salon,
    own,
    owner,
    pixel: memberOf("pixel").id,
    moka: memberOf("moka"),
  };
}

test("a personal agent acts for its owner alone, and for nobody outside its own private conversation", async () => {
  const { salon, own, owner, pixel } = await setUp();
  const run = (thread: string, requester: string | null) =>
    createJob(server.db, thread, pixel, requester);
  expect(actsForOwner(server.db, run(salon, owner))).toBe(true);
  expect(actsForOwner(server.db, run(salon, "stranger"))).toBe(false);
  expect(actsForOwner(server.db, run(salon, null))).toBe(false);
  expect(actsForOwner(server.db, run(own, null))).toBe(true);
});

test("a person without an account in a private conversation with it is a stranger, not its owner", async () => {
  const { pixel, moka } = await setUp();
  const person = newId();
  server.db
    .insert(member)
    .values({
      id: person,
      workspaceId: moka.workspaceId,
      displayName: "Josette",
      role: "member",
    })
    .run();
  const channelId = newId();
  server.db
    .insert(channel)
    .values({
      id: channelId,
      workspaceId: moka.workspaceId,
      kind: "dm",
      principalAgentMemberId: pixel,
      dmMemberId: person,
    })
    .run();
  const thread = insertThread(server.db, {
    channelId,
    title: "Telegram",
    isMain: true,
    memberId: person,
    now: new Date(),
  });
  expect(
    actsForOwner(server.db, createJob(server.db, thread, pixel, null)),
  ).toBe(false);
});

test("a stranger's run gets a visitor's file: no computer, whatever the file says", async () => {
  const { salon, owner, pixel } = await setUp();
  const header = async (requester: string) =>
    (
      await seatFileFor(
        server.db,
        createJob(server.db, salon, pixel, requester),
      )
    ).header;
  expect((await header(owner)).computer).toBe(true);
  expect((await header("stranger")).computer).toBeUndefined();
});

test("its owner may close it to other humans, and never to themselves", async () => {
  const { owner, pixel, moka } = await setUp();
  expect(mayAnswer(server.db, pixel, "stranger")).toBe(true);
  server.db
    .update(agent)
    .set({ answersOthers: false })
    .where(eq(agent.handle, "pixel"))
    .run();
  expect(mayAnswer(server.db, pixel, "stranger")).toBe(false);
  expect(mayAnswer(server.db, pixel, null)).toBe(false);
  expect(mayAnswer(server.db, pixel, owner)).toBe(true);
  expect(mayAnswer(server.db, moka.id, "stranger")).toBe(true);
});

test("an agent cannot relay a stranger to a personal agent: the requester follows the message", async () => {
  const { salon, pixel, moka } = await setUp();
  const asked = createJob(server.db, salon, moka.id, "stranger");
  const work = vi.fn<Peers["work"]>(async () => "");
  const peers: Peers = { busy: () => false, work };
  const where = {
    db: server.db,
    registry: createSecretRegistry(),
    workspaceId: moka.workspaceId,
    agentMemberId: moka.id,
    runId: asked.runId,
    peers,
  };
  const call = () => messageAgentTool(where, { to: "pixel", text: "Salut" });

  server.db
    .update(agent)
    .set({ answersOthers: false })
    .where(eq(agent.handle, "pixel"))
    .run();
  expect(await call()).toMatchObject({ failed: true });
  expect(work).not.toHaveBeenCalled();

  server.db
    .update(agent)
    .set({ answersOthers: true })
    .where(eq(agent.handle, "pixel"))
    .run();
  await call().catch(() => undefined);
  expect(work).toHaveBeenCalledWith(expect.any(String), pixel, "stranger");
});

test("what an agent knows of one person is read only when that person speaks", async () => {
  const { salon, owner, pixel, moka } = await setUp();
  const asked = createJob(server.db, salon, moka.id, owner);
  const answer = memoryTool(
    {
      db: server.db,
      registry: createSecretRegistry(),
      workspaceId: moka.workspaceId,
      agentMemberId: moka.id,
      threadId: salon,
      runId: asked.runId,
    },
    "remember",
    {
      scope: "person",
      type: "permanent",
      text: "Préfère les réponses courtes.",
    },
  );
  expect(answer.failed).toBe(false);
  const blockFor = (requester: string) => {
    const run = createJob(server.db, salon, moka.id, requester);
    return memoryBlock(server.db, { ...run, agentMemberId: moka.id }, "fr");
  };
  expect(blockFor(owner)).toContain("Préfère les réponses courtes.");
  expect(blockFor("bob")).not.toContain("Préfère les réponses courtes.");
  expect(pixel).not.toBe(moka.id);
});

test("a personal agent's private note stays out of search and context for a stranger", async () => {
  const { salon, own, owner, pixel } = await setUp();
  const { workspaceId } = memberOf("pixel");
  const now = new Date();
  server.db
    .insert(memory)
    .values({
      id: newId(),
      workspaceId,
      ownerMemberId: pixel,
      type: "permanent",
      text: "Code du portail 4821",
      travels: true,
      authorMemberId: pixel,
      createdAt: now,
      updatedAt: now,
    })
    .run();
  const seen = (threadId: string, requester: string) => {
    const run = createJob(server.db, threadId, pixel, requester);
    const where = { db: server.db, registry: createSecretRegistry(), ...run };
    return [
      memoryTool(where, "search_memory", { query: "portail" }).text,
      memoryBlock(server.db, where, "fr"),
    ].join("\n");
  };
  expect(seen(own, owner)).toContain("4821");
  expect(seen(salon, "bob")).not.toContain("4821");
});
