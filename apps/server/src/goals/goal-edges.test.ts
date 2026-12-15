// What may happen to a goal at the wrong moment (D-232).
import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { readAgentFile } from "../agents/agent-store.ts";
import { boardsOf } from "../board/board-boards.ts";
import { agent, boardColumn, channel, goal, run } from "../db/schema.ts";
import { setPlace } from "../org/org-store.ts";
import { goalOf } from "./goal-rows.ts";
import {
  act,
  aim,
  ask,
  browser,
  db,
  finish,
  giveAway,
  idle,
  lead,
  met,
  read,
  respond,
  rootId,
  set,
  start,
} from "./goal-scene.ts";
import { insertGoal, launchGoal } from "./goal-store.ts";
import { answersGoal, checksParts } from "./testing.ts";

const asks = { tool: { name: "ask_user", input: { question: "Partagé ?" } } };
const runs = () => db().select().from(run).all();
const proposes = {
  tool: {
    name: "propose_goal",
    input: { ...aim, to: "group:Dev", message: "Pour ton équipe ?" },
  },
};

test("stopped while it is checked, it stays stopped", async () => {
  const stop = async () => {
    const url = `/api/workspaces/${ws}/goals/${rootId()}/stop`;
    expect((await browser().post(url, {})).status).toBe(200);
    return met(true, false);
  };
  const { ws, agentId } = await start(
    { Moka: [set(), { text: "À toi." }, finish, { text: "Rendu." }] },
    [stop],
  );
  await ask(agentId, "/goal une app");
  const after = await act(ws, "/launch");
  expect([after.parts[0]?.status, after.turnsUsed]).toEqual(["stopped", 1]);
});

test("reached, it is no longer stopped", async () => {
  const { ws, agentId } = await start({
    Moka: [set(), { text: "À toi." }, finish, { text: "Rendu." }],
  });
  await ask(agentId, "/goal une app");
  await act(ws, "/launch");
  expect((await act(ws, "/stop")).parts[0]?.status).toBe("done");
});

test("its question dropped by the human, it goes on", async () => {
  const { ws, agentId } = await start({
    Moka: [set(), { text: "À toi." }, asks, finish, { text: "Rendu." }],
  });
  await ask(agentId, "/goal une app");
  await act(ws, "/launch");
  const waiting = runs().find((row) => row.status === "waiting")?.id;
  await browser().post(`/api/runs/${waiting}/cancel`, {});
  await idle();
  expect((await read(ws)).parts[0]?.status).toBe("done");
});

test("a word sent during a turn never makes two run at once", async () => {
  const { ws, agentId } = await start({
    Moka: [
      set(),
      { text: "À toi." },
      () => {
        respond(db().select().from(goal).get()?.threadId ?? "");
        return { text: "Premier pas." };
      },
      finish,
      { text: "Rendu." },
    ],
  });
  await ask(agentId, "/goal une app");
  const done = await act(ws, "/launch");
  expect(done.parts[0]?.status).toBe("done");
  const { threadId } = db().select().from(goal).get() ?? {};
  // Its next turn reads the word: no other run answers it beside.
  const there = runs().filter((row) => row.threadId === threadId);
  expect([there.length, done.turnsUsed]).toEqual([2, 2]);
});

test("handed back, a part does not wait for the others", async () => {
  const { ws, agentId, seats } = await start({
    Moka: [
      set({ to: "group:Dev" }),
      { text: "À toi." },
      set({ title: "Écrans", to: "milo" }),
      { tool: { name: "wait_for_team", input: {} } },
      { text: "J’attends." },
      checksParts(1),
    ],
    Milo: [
      finish,
      { tool: { name: "wait_for_team", input: {} } },
      { text: "Rendu." },
    ],
  });
  lead(ws, seats.moka, seats.milo);
  await ask(agentId, "/goal une app");
  const done = await act(ws, "/launch");
  expect(done.parts.map((one) => one.status)).toEqual(["done", "done"]);
});

test("accepted before the other agent fails, a proposal stands", async () => {
  const { ws, agentId, seats, cast } = await start({
    Moka: [proposes, { text: "Proposé." }],
    Milo: [
      answersGoal({ accept: true }),
      () => {
        throw new Error("provider down");
      },
    ],
  });
  lead(ws, seats.milo, seats.sora);
  await ask(agentId, "Fais faire l’app");
  expect((await read(ws)).parts[0]?.status).toBe("approval");
  expect(cast.seen("Moka").at(-1)).toContain("Il attend l’accord d’un humain");
});

test("a goal of a closed room is not proposed in the open", async () => {
  const { ws, agentId, seats, cast } = await start({
    Moka: [set(), { text: "À toi." }, proposes, finish, { text: "Rendu." }],
  });
  lead(ws, seats.milo, seats.sora);
  await ask(agentId, "/goal une app");
  const roomId = db().select().from(channel).get()?.id ?? "";
  db().update(goal).set({ roomId }).run();
  await act(ws, "/launch");
  expect(cast.seen("Moka").at(-1)).toContain("dans un salon fermé");
  expect(db().select().from(goal).all()).toHaveLength(1);
  expect(cast.seen("Milo")).toEqual([]);
});

test("the agent that set the goal is the one trusted to launch", async () => {
  const { ws, agentId, ids, seats } = await start({
    Moka: [set({ to: "milo" }), { text: "À toi." }],
    Milo: [finish, { text: "Rendu." }],
  });
  setPlace(db(), ws, seats.milo, { reportsTo: seats.moka, groupId: null });
  await ask(agentId, "Fais faire l’app");
  const { trustMemberId, parts } = await read(ws);
  expect([trustMemberId, parts[0]?.memberId]).toEqual([seats.moka, seats.milo]);
  await act(ws, "/launch", { always: true });
  const trusted = async (id = "") => {
    const row = db().select().from(agent).where(eq(agent.id, id)).get();
    return (await readAgentFile(row?.filePath ?? "")).header.launchGoals;
  };
  expect(await trusted(agentId)).toBe(true);
  expect(await trusted(ids.Milo)).not.toBe(true);
});

test("nobody trusts another's agent, and the refusal launches nothing", async () => {
  const { ws, agentId } = await start({ Moka: [set(), { text: "À toi." }] });
  await ask(agentId, "/goal une app");
  giveAway("moka");
  expect((await read(ws)).trustMemberId).toBeNull();
  const url = `/api/workspaces/${ws}/goals/${rootId()}/launch`;
  const refused = await browser().post(url, { always: true });
  expect(refused.status).toBe(403);
  expect((await read(ws)).parts[0]?.status).toBe("approval");
});

test("its board deleted, a goal goes on without its card", async () => {
  const { ws, seats } = await start({ Moka: [asks] });
  const base = `/api/workspaces/${ws}`;
  await browser().post(`${base}/boards`, { name: "Autre" });
  const board = boardsOf(db(), ws).find((one) => one.name === "Autre")?.id;
  const columnId = db()
    .select()
    .from(boardColumn)
    .where(eq(boardColumn.boardId, board ?? ""))
    .get()?.id;
  const made = await browser().post(`${base}/board/cards`, {
    columnId,
    title: "App",
  });
  const { id: cardId } = (await made.json()) as { id: string };
  insertGoal(db(), {
    ...aim,
    workspaceId: ws,
    cardId,
    inCharge: { memberId: seats.moka, groupId: null },
    by: seats.moka,
    requesterUserId: null,
    status: "approval",
  });
  await act(ws, "/launch");
  expect(runs().at(-1)?.status).toBe("waiting");
  const gone = await browser().get(`${base}/boards/${board}`, {
    method: "DELETE",
  });
  expect(gone.status).toBe(200);
  expect(runs().at(-1)?.status).toBe("waiting");
  const kept = await read(ws);
  expect([kept.parts[0]?.status, kept.cardId]).toEqual(["active", null]);
});

test("a nested part awaiting approval launches with its goal, or on its own", async () => {
  const { ws, seats } = await start({ Moka: [asks] });
  const inCharge = { memberId: seats.moka, groupId: null };
  const root = insertGoal(db(), {
    ...aim,
    workspaceId: ws,
    inCharge,
    by: seats.moka,
    requesterUserId: null,
    status: "approval",
  });
  const part = insertGoal(db(), {
    ...aim,
    title: "Partie",
    workspaceId: ws,
    inCharge: { memberId: seats.milo, groupId: null },
    by: seats.moka,
    requesterUserId: null,
    status: "approval",
    parent: root,
  });
  launchGoal(db(), root, null);
  expect(goalOf(db(), part.id)).toMatchObject({ status: "active", due: true });

  const other = insertGoal(db(), {
    ...aim,
    title: "Autre partie",
    workspaceId: ws,
    inCharge: { memberId: seats.milo, groupId: null },
    by: seats.moka,
    requesterUserId: null,
    status: "approval",
    parent: root,
  });
  launchGoal(db(), other, null);
  expect(goalOf(db(), other.id)).toMatchObject({ status: "active", due: true });
});

test("a verdict without exactly one answer per criterion passes nothing", async () => {
  const answer = (number: number, value: boolean) => ({
    number,
    met: value,
    reason: value ? "vu" : "non",
  });
  const { ws, agentId } = await start(
    {
      Moka: [
        set(),
        { text: "À toi." },
        finish,
        { text: "Doublon." },
        finish,
        { text: "Manquant." },
        finish,
        { text: "Inconnu." },
        finish,
        { text: "Enfin." },
      ],
    },
    [
      { criteria: [answer(1, true), answer(2, true), answer(1, false)] },
      { criteria: [answer(1, true)] },
      { criteria: [answer(1, true), answer(2, true), answer(3, true)] },
      met(true, true),
    ],
  );
  await ask(agentId, "/goal une app");
  const done = await act(ws, "/launch");
  expect([done.parts[0]?.status, done.turnsUsed]).toEqual(["done", 4]);
});
