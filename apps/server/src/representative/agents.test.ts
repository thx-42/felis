// What the representative does with the other agents: answers them, accepts a file.
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { message } from "../db/schema.ts";
import { agentWaits, representScene } from "./testing.ts";

let server: Awaited<ReturnType<typeof representScene>>["server"];
afterEach(() => server.cleanup());

const at = (minutes: number) => new Date(Date.now() + minutes * 60_000);
const asks = (text: string, message = 1) => ({
  items: [{ message, text, waits: false, urgent: false }],
});

/** Karim's seat, turned into an agent that works for the owner. */
async function setUp() {
  const s = await representScene();
  server = s.server;
  await s.follow("answer");
  const site = s.room("chantier");
  const who = { threadId: site, agentMemberId: s.karimId, userId: s.userId };
  const bodies = () =>
    s.db.select().from(message).where(eq(message.threadId, site)).all();
  return { ...s, site, who, bodies };
}

test("answers an agent that waits on its owner, and its work goes on", async () => {
  const s = await setUp();
  agentWaits(s.db, s.who).asks("On livre quand ?", ["Lundi", "Mardi"]);
  s.next(asks("On te demande quand livrer"), { reply: "Lundi.", sure: true });
  await s.watch.tick(at(1));
  expect(s.read[1]).toContain("Lundi | Mardi");
  expect(s.answered).toEqual([[s.site, "Lundi.", s.userId]]);
  expect(s.bodies().at(-1)).toMatchObject({
    authorMemberId: s.pixelId,
    forMemberId: s.ownerId,
  });
});

test("leaves the agent's question to its owner when not sure, or switched off", async () => {
  const s = await setUp();
  const agent = agentWaits(s.db, s.who);
  agent.asks("Bleu ou vert ?");
  s.next(asks("On te demande une couleur"), { reply: "Bleu.", sure: false });
  await s.watch.tick(at(1));
  expect(s.answered).toEqual([]);
  const [item] = (await s.report()).spaces[0]?.items ?? [];
  expect(item).toMatchObject({ status: "asks", reply: "Bleu." });
  // Sent by its owner, the prepared answer reaches the agent all the same.
  await server.browser.post(`/api/representative/items/${item?.id}`, {
    action: "send",
    text: "Vert.",
  });
  await server.runs.idle();
  expect(s.bodies().find((one) => one.bodyMd === "Vert.")).toMatchObject({
    authorMemberId: s.pixelId,
    runId: agent.runId,
  });

  // The first run went on: another one waits now.
  const other = agentWaits(s.db, s.who);
  await s.put("", { agentId: s.agentId, answersAgents: false });
  other.asks("Et le mur ?");
  s.next(asks("On te demande pour le mur"), { reply: "Blanc.", sure: true });
  await s.watch.tick(at(2));
  expect(s.read).toHaveLength(1);
  expect(s.answered).toEqual([]);
});

test("stops after three answers in a row, until its owner writes", async () => {
  const s = await setUp();
  const agent = agentWaits(s.db, s.who);
  for (const minute of [1, 2, 3, 4]) {
    agent.asks("Encore ?");
    // Its own answer to the one before comes first.
    s.next(asks("On te demande encore", minute === 1 ? 1 : 2), {
      reply: "Oui.",
      sure: true,
    });
    await s.watch.tick(at(minute));
  }
  expect(s.answered).toHaveLength(3);
  s.say(s.site, s.ownerId, "Continue.");
  agent.asks("Encore ?");
  s.next(asks("On te demande encore", 2), { reply: "Oui.", sure: true });
  await s.watch.tick(at(5));
  expect(s.answered).toHaveLength(4);
});

test("accepts a file its owner asked for, once they let it", async () => {
  const s = await setUp();
  s.say(s.site, s.ownerId, "Écris le devis dans devis.md.");
  const file = agentWaits(s.db, s.who).wants("write_file", {
    path: "devis.md",
    content: "Devis",
  });
  await s.watch.tick(at(1));
  expect(s.decided).toEqual([]);

  await s.put("", { agentId: s.agentId, accepts: true });
  s.next({ accept: true });
  // Its owner, if they are there, answers first.
  await s.watch.tick(at(0));
  expect(s.decided).toEqual([]);
  await s.watch.tick(at(1));
  expect(s.decided).toEqual([file]);
  expect(s.read[0]).toContain("devis.md");
  expect(s.bodies().at(-1)).toMatchObject({
    authorMemberId: s.pixelId,
    forMemberId: s.ownerId,
    bodyMd: "J’ai accepté pour toi : devis.md",
  });
});

test("never accepts a command, a patch or a server's tool, nor what it doubts", async () => {
  const s = await setUp();
  await s.put("", { agentId: s.agentId, accepts: true });
  const agent = agentWaits(s.db, s.who);
  for (const tool of [
    "bash",
    "project_apply_patch",
    "git_push",
    "mcp__bank__pay",
  ]) {
    agent.wants(tool, {});
  }
  s.next({ accept: true });
  await s.watch.tick(at(1));
  expect(s.read).toEqual([]);
  agent.wants("write_file", { path: "cles.txt", content: "x" });
  s.next({ accept: false });
  await s.watch.tick(at(1));
  await s.watch.tick(at(2));
  expect(s.read).toHaveLength(1);
  expect(s.decided).toEqual([]);
  await s.follow("prepare");
  agent.wants("write_file", { path: "b.txt", content: "x" });
  s.next({ accept: true });
  await s.watch.tick(at(3));
  expect(s.decided).toEqual([]);
});
