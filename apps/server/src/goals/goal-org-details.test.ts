// A goal's effort, its agreements decided by a human, and who may do it.
import {
  cardDetailSchema,
  type GoalDetail,
  goalDetailSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { boardsOf } from "../board/board-boards.ts";
import { agent, boardColumn, goal, member } from "../db/schema.ts";
import { runFileOf } from "../runs/responder.ts";
import { writeAgreement } from "./agreements.ts";
import { agreementsText } from "./goal-ask.ts";
import {
  browser,
  db,
  finish,
  idle,
  met,
  rootId,
  secondMember,
  start,
} from "./goal-scene.ts";

const aim = {
  title: "Faire une app",
  objective: "Une app de dépenses.",
  criteria: ["Elle démarre"],
};

async function goalOf(url: string): Promise<GoalDetail> {
  const response = await browser().get(url);
  expect(response.status).toBe(200);
  return goalDetailSchema.parse(await response.json());
}

test("a goal's effort overrides the agent's own for its turns", async () => {
  const { ws, seats } = await start({ Moka: [finish, { text: "Rendu." }] }, [
    met(true),
  ]);
  const made = await browser().post(`/api/workspaces/${ws}/goals`, {
    ...aim,
    maxTurns: 5,
    effort: "high",
    assignee: { kind: "member", memberId: seats.moka },
  });
  expect(made.status).toBe(201);
  const detail = goalDetailSchema.parse(await made.json());
  expect(detail.effort).toBe("high");
  await idle();
  const row = db().select().from(goal).where(eq(goal.id, rootId())).get();
  const file = await runFileOf(db(), {
    runId: "check",
    threadId: row?.threadId ?? "",
    workspaceId: ws,
    agentMemberId: seats.moka,
  });
  expect(file.header.effort).toBe("high");
});

test("the person a goal works for decides an agreement; a member without right cannot", async () => {
  const {
    ws,
    humanId: teo,
    agentId,
    seats,
  } = await start({ Moka: [finish, { text: "Rendu." }] }, [met(true)]);
  const teoUserId = db()
    .select({ userId: member.userId })
    .from(member)
    .where(eq(member.id, teo))
    .get()?.userId;
  db()
    .update(agent)
    .set({ ownerUserId: teoUserId })
    .where(eq(agent.id, agentId))
    .run();
  const columnId =
    db()
      .select()
      .from(boardColumn)
      .where(eq(boardColumn.boardId, boardsOf(db(), ws)[0]?.id ?? ""))
      .get()?.id ?? "";
  const card = cardDetailSchema.parse(
    await (
      await browser().post(`/api/workspaces/${ws}/board/cards`, {
        columnId,
        title: "App",
      })
    ).json(),
  );
  const made = await browser().post(`/api/workspaces/${ws}/goals`, {
    ...aim,
    cardId: card.id,
    maxTurns: 5,
    assignee: { kind: "member", memberId: seats.moka },
  });
  expect(made.status).toBe(201);
  await idle();
  writeAgreement(db(), rootId(), {
    title: "Endpoints",
    body: "GET /expenses",
    by: seats.moka,
    parties: [seats.moka, seats.milo],
    decided: false,
  });
  const url = `/api/workspaces/${ws}/goals/${rootId()}/agreements`;
  const [deal] = (await goalOf(`/api/workspaces/${ws}/goals/${rootId()}`))
    .agreements;
  expect(deal?.decided).toBe(false);
  const decide = await browser().post(`${url}/${deal?.id}/decide`, {});
  expect(decide.status).toBe(200);
  const decided = goalDetailSchema.parse(await decide.json());
  expect(decided.agreements[0]).toMatchObject({
    decided: true,
    decidedByMemberId: teo,
  });
  expect(decided.mayDecide).toBe(true);
  expect(agreementsText(db(), rootId(), "fr")).toContain("décidé par");
  const lea = await secondMember(ws);
  const refused = await lea.browser.post(`${url}/${deal?.id}/decide`, {});
  expect(refused.status).toBe(403);
});
