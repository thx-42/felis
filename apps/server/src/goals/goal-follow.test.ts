import { createdRoomSchema, goalDetailSchema } from "@felis/shared";
import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { goal } from "../db/schema.ts";
import {
  aim,
  browser,
  db,
  finish,
  giveAway,
  idle,
  read,
  rootId,
  secondMember,
  start,
} from "./goal-scene.ts";

const report = {
  tool: { name: "finish_goal", input: { report: "Deux hôtels : A et B." } },
};

/** Moka reached a goal; what comes next is asked of the same agent. */
async function reached(more: Parameters<typeof start>[0] = {}) {
  const scene = await start({
    Moka: [report, { text: "Rendu." }, finish, { text: "Rendu." }],
    ...more,
  });
  const { ws, seats } = scene;
  const url = `/api/workspaces/${ws}/goals`;
  const body = {
    ...aim,
    assignee: { kind: "member", memberId: seats.moka },
    maxTurns: 5,
  };
  expect((await browser().post(url, body)).status).toBe(201);
  await idle();
  const follow = (extra = {}, by = browser()) =>
    by.post(url, { ...body, title: "Réserver", after: rootId(), ...extra });
  return { ...scene, url, follow };
}

test("a follow-up starts from the report, and both goals name each other", async () => {
  const { ws, url, follow, cast } = await reached();
  const first = rootId();
  const before = cast.seen("Moka").length;
  const made = goalDetailSchema.parse(await (await follow()).json());
  await idle();
  expect(cast.seen("Moka")[before]).toContain("Deux hôtels : A et B.");
  expect(made.after).toEqual({ id: first, title: aim.title });
  expect((await read(ws)).next).toEqual([{ id: made.id, title: "Réserver" }]);

  db().delete(goal).where(eq(goal.id, first)).run();
  const left = await (await browser().get(`${url}/${made.id}`)).json();
  expect(goalDetailSchema.parse(left).after).toBeNull();
});

test("only a reached goal is followed", async () => {
  const { follow } = await reached();
  db().update(goal).set({ status: "stopped" }).run();
  expect((await follow()).status).toBe(400);
  expect((await follow({ after: "nowhere" })).status).toBe(404);
});

test("who may not see a goal can neither follow it nor read its work", async () => {
  const { ws, url, follow, seats } = await reached();
  const lea = await secondMember(ws);
  const seen = await lea.browser.get(`${url}/${rootId()}`);
  const { parts } = goalDetailSchema.parse(await seen.json());
  expect(parts[0]?.workThreadId).toBeNull();
  expect((await read(ws)).parts[0]?.workThreadId).not.toBeNull();

  giveAway("moka");
  const taken = await follow(
    { assignee: { kind: "member", memberId: seats.milo } },
    lea.browser,
  );
  expect(taken.status).toBe(404);
});

test("a result of a closed room is not handed to an agent outside it", async () => {
  const { ws, follow, seats } = await reached();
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
  const first = rootId();
  db().update(goal).set({ roomId: room }).run();
  const outside = { assignee: { kind: "member", memberId: seats.milo } };
  expect((await follow(outside)).status).toBe(403);
  const next = goalDetailSchema.parse(await (await follow()).json());
  const row = db().select().from(goal).where(eq(goal.id, next.id)).get();
  expect([row?.roomId, row?.afterGoalId]).toEqual([room, first]);
  await idle();
});
