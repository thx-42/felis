// Who sees and starts a goal (D-232): the API, as the screens call it.
import {
  cardDetailSchema,
  createdRoomSchema,
  goalDetailSchema,
  goalDraftSchema,
} from "@felis/shared";
import { eq, isNotNull } from "drizzle-orm";
import { expect, test } from "vitest";
import { boardsOf } from "../board/board-boards.ts";
import { boardColumn, goal, member } from "../db/schema.ts";
import {
  act,
  aim,
  ask,
  browser,
  db,
  finish,
  idle,
  list,
  met,
  onBoard,
  read,
  rootId,
  set,
  start,
} from "./goal-scene.ts";

test("a card becomes a goal, from criteria its agent suggests", async () => {
  const { ws, seats } = await start({ Moka: [finish, { text: "Rendu." }] }, [
    { ...aim, title: "App" },
    met(true, true),
  ]);
  const columnId =
    db()
      .select()
      .from(boardColumn)
      .where(eq(boardColumn.boardId, boardsOf(db(), ws)[0]?.id ?? ""))
      .get()?.id ?? "";
  const made = await browser().post(`/api/workspaces/${ws}/board/cards`, {
    columnId,
    title: "App",
  });
  const { id: cardId } = cardDetailSchema.parse(await made.json());
  const drafted = await browser().post(`/api/workspaces/${ws}/goals/draft`, {
    text: "Une app de dépenses",
    agentMemberId: seats.moka,
  });
  const draft = goalDraftSchema.parse(await drafted.json());
  expect(draft.criteria).toEqual(aim.criteria);
  const body = {
    ...draft,
    title: "App",
    objective: "Une app de dépenses",
    cardId,
    maxTurns: 5,
    assignee: { kind: "member", memberId: seats.moka },
  };
  const url = `/api/workspaces/${ws}/goals`;
  const launched = await browser().post(url, body);
  // The human wrote it themselves: nothing left to approve.
  const before = goalDetailSchema.parse(await launched.json());
  expect(before.parts[0]?.status).not.toBe("approval");
  expect((await browser().post(url, body)).status).toBe(400);
  // A goal now: neither on the board nor among the archived cards.
  expect([await onBoard(ws), await onBoard(ws, true)]).toEqual([[], []]);
  await idle();
  const done = await read(ws);
  expect([done.parts[0]?.status, done.cardId]).toEqual(["done", cardId]);
  expect(await onBoard(ws)).toEqual([]);
});

test("stopped, it gives its card back, and takes it again when reopened", async () => {
  const asks = { tool: { name: "ask_user", input: { question: "Ça va ?" } } };
  const { ws, seats } = await start({ Moka: [asks] });
  const base = `/api/workspaces/${ws}`;
  const columnId =
    db()
      .select()
      .from(boardColumn)
      .where(eq(boardColumn.boardId, boardsOf(db(), ws)[0]?.id ?? ""))
      .get()?.id ?? "";
  const made = await browser().post(`${base}/board/cards`, {
    columnId,
    title: "App",
  });
  const { id: cardId } = cardDetailSchema.parse(await made.json());
  await browser().post(`${base}/goals`, {
    ...aim,
    cardId,
    maxTurns: 5,
    assignee: { kind: "member", memberId: seats.moka },
  });
  await idle();
  expect(await onBoard(ws)).toEqual([]);
  await act(ws, "/stop");
  expect(await onBoard(ws)).toEqual(["App"]);
  await act(ws, "/reopen", { body: "Continue" });
  expect(await onBoard(ws)).toEqual([]);
});

test("a human makes a goal without any card", async () => {
  const { ws, seats } = await start({ Moka: [finish, { text: "Rendu." }] });
  const made = await browser().post(`/api/workspaces/${ws}/goals`, {
    ...aim,
    maxTurns: 5,
    assignee: { kind: "member", memberId: seats.moka },
  });
  expect(made.status).toBe(201);
  await idle();
  expect(await list(ws)).toMatchObject([{ title: aim.title, status: "done" }]);
  expect(await onBoard(ws)).toEqual([]);
});

test("refused, a goal leaves no card behind and starts nothing", async () => {
  const { ws, agentId } = await start({ Moka: [set(), { text: "À toi." }] });
  await ask(agentId, "/goal une app");
  const refused = await act(ws, "/refuse");
  expect([refused.parts[0]?.status, refused.turnsUsed]).toEqual(["refused", 0]);
  expect(await onBoard(ws)).toEqual([]);
});

test("born in a closed room, it is hidden from those kept out", async () => {
  const { ws, agentId, seats } = await start({
    Moka: [set(), { text: "À toi." }],
  });
  await ask(agentId, "/goal une app");
  const made = await browser().post(`/api/workspaces/${ws}/rooms`, {
    name: "Direction",
    categoryId: null,
    principalAgentMemberId: seats.moka,
  });
  const room = createdRoomSchema.parse(await made.json()).id;
  const closed = await browser().get(`/api/rooms/${room}/settings`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      name: "Direction",
      description: "",
      categoryId: null,
      principal: { kind: "agent", id: seats.moka },
      entry: { memberIds: [seats.moka], roleIds: [] },
      grants: [],
    }),
  });
  expect(closed.status).toBe(204);
  db().update(goal).set({ roomId: room }).run();
  const url = `/api/workspaces/${ws}/goals/${rootId()}`;
  expect((await browser().get(url)).status).toBe(200);
  expect(await list(ws)).toHaveLength(1);
  // The workspace's owner sees every room (D-230); a member does not.
  db()
    .update(member)
    .set({ role: "member" })
    .where(isNotNull(member.userId))
    .run();
  expect((await browser().get(url)).status).toBe(404);
  expect(await list(ws)).toEqual([]);
  expect((await browser().post(`${url}/launch`, {})).status).toBe(404);
});
