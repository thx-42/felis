// What a goal's agents are told, for whom they work, and where (D-232).
import { isNotNull } from "drizzle-orm";
import { expect, test } from "vitest";
import { boardsOf } from "../board/board-boards.ts";
import { createCard } from "../board/board-cards.ts";
import { columnsOf, ensureColumns } from "../board/board-columns.ts";
import { goal, member } from "../db/schema.ts";
import { splitWorkflowInput } from "../guard/entered.ts";
import { readsOutside } from "../guard/outside.ts";
import { hiddenThread } from "../proactive/hidden-thread.ts";
import { speakerIn } from "../providers/account.ts";
import { turnAsk } from "./goal-ask.ts";
import { changeGoal, reopenGoal, tellGoal } from "./goal-human.ts";
import { criteriaOf, goalOf, markCriterion, patchGoal } from "./goal-rows.ts";
import { aim, db, giveAway, start } from "./goal-scene.ts";
import { insertGoal, sayToTeam } from "./goal-store.ts";
import { goalThread } from "./goal-thread.ts";

async function scene() {
  const { ws, agentId, seats } = await start({});
  const human = db()
    .select()
    .from(member)
    .where(isNotNull(member.userId))
    .get();
  if (!human?.userId) throw new Error("no human");
  const make = (more: Partial<Parameters<typeof insertGoal>[1]> = {}) =>
    insertGoal(db(), {
      ...aim,
      workspaceId: ws,
      inCharge: { memberId: seats.moka, groupId: null },
      by: seats.moka,
      requesterUserId: human.userId,
      status: "approval",
      ...more,
    });
  const now = (id: string) => {
    const row = goalOf(db(), id);
    if (!row) throw new Error("no goal");
    return row;
  };
  return { ws, agentId, seats, human, userId: human.userId, make, now };
}

test("a human's words are theirs, an agent's are only information", async () => {
  const { seats, human, make, now } = await scene();
  const { id } = make({ status: "active" });
  tellGoal(db(), now(id), human.id, "Prends Mollie");
  sayToTeam(db(), id, { by: seats.milo, text: "Prends Stripe", to: [] });
  const { request, input } = splitWorkflowInput(turnAsk(db(), now(id)));
  expect(request).toContain("Prends Mollie");
  expect(request).not.toContain("Prends Stripe");
  expect(input).toContain("Prends Stripe");
  patchGoal(db(), id, { status: "done" });
  reopenGoal(db(), now(id), human.id, "Il manque le total");
  const again = splitWorkflowInput(turnAsk(db(), now(id)));
  expect(again.request).toContain("Il manque le total");
  // What another agent answers or reports never reads as an order either.
  expect(["propose_goal", "read_goal"].every(readsOutside)).toBe(true);
});

test("a word to an agent whose part is over reaches the chief", async () => {
  const { seats, human, make, now } = await scene();
  const root = make({ status: "waiting" });
  const inCharge = { memberId: seats.milo, groupId: null };
  make({ parent: root, inCharge, status: "done" });
  tellGoal(db(), now(root.id), human.id, "@milo le total est faux");
  expect(now(root.id)).toMatchObject({ status: "active", due: true });
});

test("changed before its launch, it goes to whoever is chosen", async () => {
  const { seats, human, userId, make, now } = await scene();
  const { id } = make();
  const assignee = { kind: "member" as const, memberId: seats.milo };
  changeGoal(
    db(),
    now(id),
    { title: "Autre titre", assignee },
    {
      memberId: human.id,
      userId,
    },
  );
  expect(now(id)).toMatchObject({
    title: "Autre titre",
    ownerMemberId: seats.milo,
  });
});

test("a card carries one open goal, even reopened", async () => {
  const { ws, human, make, now } = await scene();
  const board = boardsOf(db(), ws)[0]?.id ?? "";
  ensureColumns(db(), ws, board);
  const columnId = columnsOf(db(), board)[0]?.id ?? "";
  const { id: cardId } = createCard(db(), ws, human.id, {
    columnId,
    title: "App",
  });
  const { id } = make({ cardId });
  patchGoal(db(), id, { status: "done" });
  make({ cardId });
  expect(() => reopenGoal(db(), now(id), human.id, "Encore")).toThrow(
    expect.objectContaining({ code: "INVALID_REQUEST" }),
  );
});

test("its turns run for whoever launched it, in threads of their own", async () => {
  const { agentId, seats, human, userId, make } = await scene();
  // Someone else's personal agent, which answers others.
  giveAway("milo");
  const inCharge = { memberId: seats.milo, groupId: null };
  const lent = goalThread(db(), make({ inCharge }));
  expect(speakerIn(db(), lent.id)).toBe(userId);
  const own = goalThread(db(), make());
  db().delete(goal).run();
  const input = { userId, humanMemberId: human.id, agentId };
  const { id } = hiddenThread(db(), { ...input, locale: "fr" });
  expect(id).not.toBe(own.id);
});

test("changed under way, it keeps what is reached and tells its team", async () => {
  const { human, userId, seats, make, now } = await scene();
  const viewer = { memberId: human.id, userId };
  const { id } = make({ status: "active", criteria: ["Un", "Deux"] });
  const [first] = criteriaOf(db(), id);
  markCriterion(db(), first?.id ?? "", true, "fait");
  patchGoal(db(), id, { turnsUsed: 5 });
  changeGoal(db(), now(id), { criteria: ["Un", "Trois"] }, viewer);
  expect(
    criteriaOf(db(), id).map(({ text, met, note }) => ({ text, met, note })),
  ).toEqual([
    { text: "Un", met: true, note: "fait" },
    { text: "Trois", met: false, note: null },
  ]);
  const { request } = splitWorkflowInput(turnAsk(db(), now(id)));
  expect(request).toContain("J’ai modifié l’objectif");
  const refused = (input: Parameters<typeof changeGoal>[2]) => () =>
    changeGoal(db(), now(id), input, viewer);
  expect(refused({ maxTurns: 4 })).toThrow(/5/);
  expect(
    refused({ assignee: { kind: "member", memberId: seats.milo } }),
  ).toThrow();
  patchGoal(db(), id, { status: "checking" });
  expect(refused({ title: "Trop tard" })).toThrow();
});
