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
  cardColumn,
  db,
  finish,
  idle,
  met,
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
  await idle();
  expect((await read(ws)).parts[0]?.status).toBe("done");
  expect((await cardColumn(ws)).card?.id).toBe(cardId);
});

test("refused, a goal leaves no card behind and starts nothing", async () => {
  const { ws, agentId } = await start({ Moka: [set(), { text: "À toi." }] });
  await ask(agentId, "/goal une app");
  const refused = await act(ws, "/refuse");
  expect([refused.parts[0]?.status, refused.turnsUsed]).toEqual(["refused", 0]);
  expect((await cardColumn(ws)).card).toBeUndefined();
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
  const none = { view: false, write: false, upload: false, manage: false };
  const closed = await browser().get(`/api/rooms/${room}/access`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      grants: [{ kind: "role", id: "member", ...none }],
    }),
  });
  expect(closed.status).toBe(204);
  db().update(goal).set({ roomId: room }).run();
  const url = `/api/workspaces/${ws}/goals/${rootId()}`;
  expect((await browser().get(url)).status).toBe(200);
  // The workspace's owner sees every room (D-230); a member does not.
  db()
    .update(member)
    .set({ role: "member" })
    .where(isNotNull(member.userId))
    .run();
  expect((await browser().get(url)).status).toBe(404);
  expect((await browser().post(`${url}/launch`, {})).status).toBe(404);
});
