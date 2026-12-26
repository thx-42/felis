import {
  boardSchema,
  boardsSchema,
  dmResponseSchema,
  threadStateSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { memory } from "../db/memory-schema.ts";
import { boardCard, member, message, run } from "../db/schema.ts";
import { scriptedModel } from "../runs/testing.ts";
import type { createSignedInApp } from "./testing.ts";
import { firstAgent } from "./testing-runs.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
let place: Omit<Awaited<ReturnType<typeof firstAgent>>, "server">;
let turns: number;

beforeEach(async () => {
  turns = 0;
  const { server: started, ...rest } = await firstAgent(() => {
    turns += 1;
    return scriptedModel([`Réponse ${turns}.`]);
  });
  server = started;
  place = rest;
});
afterEach(() => server.cleanup());

async function messages(threadId = place.threadId) {
  const response = await server.browser.get(
    `/api/threads/${threadId}/messages`,
  );
  return threadStateSchema.parse(await response.json()).messages;
}

async function ask(bodyMd: string, threadId = place.threadId) {
  await server.browser.post(`/api/threads/${threadId}/messages`, { bodyMd });
  await server.runs.idle();
  return messages(threadId);
}

const act = (id: string | undefined, name: string) =>
  server.browser.post(`/api/messages/${id}/${name}`, {});

test("the last reply is replaced by another one", async () => {
  const before = await ask("Raconte");
  expect((await act(before.at(-1)?.id, "redo")).status).toBe(201);
  await server.runs.idle();
  expect((await messages()).slice(-2).map((one) => one.bodyMd)).toEqual([
    "Raconte",
    "Réponse 2.",
  ]);
});

test("an older reply, or one asked by someone else, stays", async () => {
  const older = (await ask("Un")).at(-1);
  const last = (await ask("Deux")).at(-1);
  expect((await act(older?.id, "redo")).status).toBe(409);
  server.db
    .update(run)
    .set({ requesterUserId: null })
    .where(eq(run.id, last?.runId ?? ""))
    .run();
  expect((await act(last?.id, "redo")).status).toBe(403);
  expect((await messages()).at(-1)?.id).toBe(last?.id);
});

test("a message becomes a card of the first column", async () => {
  const said = await ask("Appeler le plombier\nAvant mardi.");
  const asked = said.at(-2);
  expect((await act(asked?.id, "task")).status).toBe(201);
  const base = `/api/workspaces/${place.workspaceId}/boards`;
  const { boards } = boardsSchema.parse(
    await (await server.browser.get(base)).json(),
  );
  const board = boardSchema.parse(
    await (await server.browser.get(`${base}/${boards[0]?.id}`)).json(),
  );
  expect(board.cards).toMatchObject([
    { title: "Appeler le plombier", columnId: board.columns[0]?.id },
  ]);
});

test("a very long answer still becomes a card, cut at what one holds", async () => {
  const said = await ask("Raconte tout");
  const reply = said.at(-1)?.id ?? "";
  server.db
    .update(message)
    .set({ bodyMd: `Tout\n${"détail ".repeat(4000)}` })
    .where(eq(message.id, reply))
    .run();
  expect((await act(reply, "task")).status).toBe(201);
  const card = server.db.select().from(boardCard).get();
  expect(card?.title).toBe("Tout");
  expect(card?.descriptionMd).toHaveLength(20_000);
});

test("what is kept from a private talk stays about its person", async () => {
  const agent = server.db
    .select()
    .from(member)
    .where(eq(member.workspaceId, place.workspaceId))
    .all()
    .find((one) => one.agentId !== null);
  const opened = await server.browser.post(`/api/agents/${agent?.agentId}/dm`, {
    workspaceId: place.workspaceId,
  });
  const { threadId } = dmResponseSchema.parse(await opened.json());
  const said = await ask("Je suis allergique aux noix", threadId);
  const mine = said.find((one) => one.bodyMd.includes("noix"));
  expect((await act(mine?.id, "remember")).status).toBe(201);
  const [row] = server.db.select().from(memory).all();
  expect(row).toMatchObject({
    ownerMemberId: agent?.id,
    text: "Je suis allergique aux noix",
    sourceMessageId: mine?.id,
  });
  expect(row?.aboutUserId).not.toBeNull();
});
