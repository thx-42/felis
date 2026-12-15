// A goal (D-232): launched by a human, worked on turn after turn, and checked
// by another reader than the agent.
import { and, eq, sql } from "drizzle-orm";
import { expect, test } from "vitest";
import { goal, message } from "../db/schema.ts";
import {
  act,
  ask,
  db,
  finish,
  idle,
  list,
  met,
  onBoard,
  read,
  restart,
  rootId,
  set,
  start,
} from "./goal-scene.ts";

test("a goal waits for the human, then goes on until it is checked", async () => {
  const { ws, agentId, cast } = await start(
    {
      Moka: [
        set(),
        { text: "À toi de lancer." },
        { text: "Premier pas." },
        finish,
        { text: "Rendu." },
        finish,
        { text: "Rendu encore." },
      ],
    },
    [met(true, false), met(true, true)],
  );
  const threadId = await ask(agentId, "/goal une app de dépenses");
  const before = await read(ws);
  expect(before.parts[0]?.status).toBe("approval");
  expect(before.turnsUsed).toBe(0);
  const shown = db()
    .select()
    .from(message)
    .where(eq(message.threadId, threadId))
    .all()
    .filter((row) => row.card !== null);
  expect(shown).toHaveLength(1);
  expect(await list(ws)).toMatchObject([
    { status: "approval", needsYou: true, criteria: { met: 0, total: 2 } },
  ]);

  const after = await act(ws, "/launch");
  expect(after.parts[0]?.status).toBe("done");
  expect(after.turnsUsed).toBe(3);
  expect(after.parts[0]?.criteria.every((one) => one.met)).toBe(true);
  // Sent back once, with what was missing.
  expect(cast.seen("Moka").at(-1)).toContain("pas de total");
  const [listed] = await list(ws);
  expect(listed).toMatchObject({ status: "done", needsYou: false });
  expect(listed?.criteria).toEqual({ met: 2, total: 2 });
  expect(listed?.endedAt).not.toBeNull();
  // It has its own page: the to-do stay the humans'.
  expect(await onBoard(ws)).toEqual([]);
  // The work stays out of the conversation.
  const bodies = db()
    .select({ body: message.bodyMd })
    .from(message)
    .where(and(eq(message.threadId, threadId), eq(message.hidden, false)))
    .all();
  expect(bodies.map((row) => row.body)).not.toContain("Premier pas.");
});

test("out of turns it stops, and goes on when the human adds some", async () => {
  const { ws, agentId } = await start({
    Moka: [
      set({ max_turns: 2 }),
      { text: "À toi." },
      { text: "Un." },
      { text: "Deux." },
      finish,
      { text: "Rendu." },
    ],
  });
  await ask(agentId, "/goal une app");
  const held = await act(ws, "/launch");
  expect([held.paused, held.turnsUsed]).toEqual(["turns", 2]);
  expect((await list(ws))[0]?.needsYou).toBe(true);
  const done = await act(ws, "/resume", { addTurns: 3 });
  expect([done.paused, done.parts[0]?.status]).toEqual([null, "done"]);
  expect([done.turnsUsed, done.maxTurns]).toEqual([3, 5]);
});

test("reopened after using all its turns, it gets more and goes on", async () => {
  const { ws, agentId } = await start({
    Moka: [
      set({ max_turns: 1 }),
      { text: "À toi de lancer." },
      { text: "À toi." },
      finish,
      { text: "Rendu." },
    ],
  });
  await ask(agentId, "/goal une app");
  const first = await act(ws, "/launch");
  expect([first.turnsUsed, first.maxTurns]).toEqual([1, 1]);
  const stopped = await act(ws, "/stop");
  expect(stopped.parts[0]?.status).toBe("stopped");
  const reopened = await act(ws, "/reopen", {
    body: "Continue le travail.",
  });
  expect(reopened.paused).toBeNull();
  expect(reopened.maxTurns).toBeGreaterThan(first.maxTurns);
  expect(reopened.parts[0]?.status).toBe("done");
});

test("its question waits for the human, who may also stop it", async () => {
  const { ws, agentId, seats } = await start({
    Moka: [
      set(),
      { text: "À toi." },
      { tool: { name: "ask_user", input: { question: "Partagé ?" } } },
      { text: "Noté." },
    ],
  });
  await ask(agentId, "/goal une app");
  const asking = await act(ws, "/launch");
  expect(asking.parts[0]?.asks?.mine).toBe(true);
  const threadId = asking.parts[0]?.asks?.threadId;
  const [listed] = await list(ws);
  expect([listed?.needsYou, listed?.asking]).toEqual([
    true,
    [{ threadId, memberId: seats.moka }],
  ]);
  const stopped = await act(ws, "/stop");
  expect(stopped.parts[0]?.status).toBe("stopped");
  expect(stopped.parts[0]?.asks).toBeNull();
  expect(stopped.turnsUsed).toBe(1);
});

test("told not to ask again, it launches its next goals itself", async () => {
  const { ws, agentId, seats } = await start({
    Moka: [
      set(),
      { text: "À toi." },
      finish,
      { text: "Rendu." },
      set(),
      { text: "Lancé." },
      finish,
      { text: "Rendu." },
    ],
  });
  await ask(agentId, "/goal une app");
  await act(ws, "/launch", { always: true });
  await ask(agentId, "Encore");
  const rows = db().select().from(goal).all();
  expect(rows.map((row) => row.status)).toEqual(["done", "done"]);
  expect(rows.map((row) => row.approvedBy !== null)).toEqual([true, false]);
  expect(rows[1]?.ownerMemberId).toBe(seats.moka);
});

test("a restart takes the work up where it was cut", async () => {
  const { ws, agentId } = await start({
    Moka: [set(), { text: "À toi." }, finish, { text: "Rendu." }],
  });
  await ask(agentId, "/goal une app");
  const id = rootId();
  // As the stopped server left it: launched, its turn lost with it.
  db()
    .update(goal)
    .set({ status: "active", runId: "gone", approvedBy: "x" })
    .where(eq(goal.id, id))
    .run();
  restart();
  await idle();
  expect((await read(ws)).parts[0]?.status).toBe("done");
});

test("a turn that fails to start gives its credit back and starts once on resume", async () => {
  const { ws, agentId } = await start({
    Moka: [set(), { text: "À toi." }, finish, { text: "Rendu." }],
  });
  await ask(agentId, "/goal une app");
  // The database refuses the turn's hidden question, as a full disk would.
  db().run(
    sql.raw(
      "CREATE TRIGGER refuse_turn BEFORE INSERT ON message WHEN NEW.hidden = 1 BEGIN SELECT RAISE(ABORT, 'refused'); END",
    ),
  );
  const held = await act(ws, "/launch");
  expect([held.paused, held.turnsUsed]).toEqual(["error", 0]);
  const part = db()
    .select()
    .from(goal)
    .where(eq(goal.id, held.parts[0]?.id ?? ""))
    .get();
  expect([part?.due, part?.runId]).toEqual([true, null]);

  db().run(sql.raw("DROP TRIGGER refuse_turn"));
  const done = await act(ws, "/resume", { addTurns: 1 });
  expect([done.paused, done.parts[0]?.status, done.turnsUsed]).toEqual([
    null,
    "done",
    1,
  ]);
});
