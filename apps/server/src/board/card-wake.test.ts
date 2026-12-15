// An agent given a card, or told of a human's comment, works on it and answers on the card.
import { type Board, cardDetailSchema } from "@felis/shared";
import { eq } from "drizzle-orm";
import pino from "pino";
import { afterEach, expect, test } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { member, message, schedule } from "../db/schema.ts";
import { createWakes } from "../proactive/agent-wakes.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { sequenceModel } from "../runs/testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

async function setUp() {
  const script = { current: sequenceModel([{ text: "NOTHING" }]) };
  server = await createSignedInApp({
    modelFactory: () => script.current.model,
  });
  const { ws, agentId } = await workspaceWithMoka(server);
  const moka =
    server.db
      .select({ id: member.id })
      .from(member)
      .where(eq(member.agentId, agentId))
      .get()?.id ?? "";
  const boards = (await (
    await server.browser.get(`/api/workspaces/${ws}/boards`)
  ).json()) as { boards: { id: string }[] };
  const boardId = boards.boards[0]?.id ?? "";
  const board = (await (
    await server.browser.get(`/api/workspaces/${ws}/boards/${boardId}`)
  ).json()) as Board;
  const wakes = createWakes({
    db: server.db,
    logger: pino({ level: "silent" }),
    runs: server.runs,
    notify: () => undefined,
  });
  const due = () =>
    server.db.select().from(schedule).where(eq(schedule.kind, "card")).all();
  const fire = async () => {
    for (const row of due()) {
      server.db.delete(schedule).where(eq(schedule.id, row.id)).run();
      await wakes.onDue({
        id: row.id,
        workspaceId: row.workspaceId,
        kind: "card",
        refId: row.refId,
        nodeId: null,
        payload: row.payload,
        scheduledAt: row.nextAt,
      });
    }
  };
  return { ws, moka, column: board.columns[0]?.id ?? "", script, due, fire };
}

test("an assigned agent works in hidden and answers on the card", async () => {
  const { ws, moka, column, script, due, fire } = await setUp();
  const created = cardDetailSchema.parse(
    await (
      await server.browser.post(`/api/workspaces/${ws}/board/cards`, {
        columnId: column,
        title: "Préparer le TDAC",
        assignees: [{ kind: "member", memberId: moka }],
      })
    ).json(),
  );
  expect(due()).toMatchObject([
    { refId: moka, payload: { cardId: created.id, reason: "assigned" } },
  ]);
  script.current = sequenceModel([{ text: "Je m'en occupe ce soir." }]);
  await fire();
  const ask = server.db
    .select()
    .from(message)
    .all()
    .find((row) => row.bodyMd.includes("Préparer le TDAC"));
  expect(ask?.hidden).toBe(true);
  const card = cardDetailSchema.parse(
    await (
      await server.browser.get(
        `/api/workspaces/${ws}/board/cards/${created.id}`,
      )
    ).json(),
  );
  expect(card.activity.at(-1)).toMatchObject({
    kind: "comment",
    memberId: moka,
    body: "Je m'en occupe ce soir.",
  });
});

test("a human's comment wakes the agent once; NOTHING adds no comment", async () => {
  const { ws, moka, column, due, fire } = await setUp();
  const created = cardDetailSchema.parse(
    await (
      await server.browser.post(`/api/workspaces/${ws}/board/cards`, {
        columnId: column,
        title: "Relire le contrat",
        assignees: [{ kind: "member", memberId: moka }],
      })
    ).json(),
  );
  await fire();
  const comment = (body: string) =>
    server.browser.post(
      `/api/workspaces/${ws}/board/cards/${created.id}/comments`,
      { body },
    );
  await comment("Regarde surtout l'article 4.");
  await comment("Et l'article 7.");
  expect(due()).toMatchObject([{ payload: { reason: "comment" } }]);
  await fire();
  const card = cardDetailSchema.parse(
    await (
      await server.browser.get(
        `/api/workspaces/${ws}/board/cards/${created.id}`,
      )
    ).json(),
  );
  expect(card.activity.filter((one) => one.kind === "comment")).toHaveLength(2);
});

test("an assignment removed before the wake starts nothing", async () => {
  const { ws, moka, column, due, fire } = await setUp();
  const created = cardDetailSchema.parse(
    await (
      await server.browser.post(`/api/workspaces/${ws}/board/cards`, {
        columnId: column,
        title: "Ranger la cave",
        assignees: [{ kind: "member", memberId: moka }],
      })
    ).json(),
  );
  expect(due()).toHaveLength(1);
  await server.browser.get(`/api/workspaces/${ws}/board/cards/${created.id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ assignees: [] }),
  });
  await fire();
  const asked = server.db
    .select()
    .from(message)
    .all()
    .some((row) => row.bodyMd.includes("Ranger la cave"));
  expect(asked).toBe(false);
});
