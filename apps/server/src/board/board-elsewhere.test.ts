// In private with its owner, a personal agent finds the cards it was given in
// their other workspaces; in a room, it never shows them (D-421).
import { createAgentResponseSchema, workspaceSchema } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { openDmAt } from "../chat/dms.ts";
import { member, user } from "../db/schema.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { sequenceModel } from "../runs/testing.ts";
import { boardsOf } from "./board-boards.ts";
import { createCard } from "./board-cards.ts";
import { columnsOf } from "./board-columns.ts";
import { readCard } from "./board-read.ts";
import { boardTool } from "./board-tools.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
let home: string;
let office: string;
let pixel: string;
let owner: string;
let cardId: string;

const seat = (workspaceId: string) =>
  server.db
    .select({ id: member.id })
    .from(member)
    .where(and(eq(member.agentId, pixel), eq(member.workspaceId, workspaceId)))
    .get()?.id ?? "";

const privately = (workspaceId: string) => ({
  db: server.db,
  workspaceId,
  agentMemberId: seat(workspaceId),
  threadId: openDmAt(server.db, owner, pixel, workspaceId).threadId,
});

beforeEach(async () => {
  server = await createSignedInApp({
    modelFactory: () => sequenceModel([{ text: "Salut." }]).model,
  });
  home = (await workspaceWithMoka(server)).ws;
  const made = await server.browser.post("/api/workspaces", {
    name: "Bureau",
    icon: "B",
    locale: "fr",
    timezone: "Europe/Paris",
  });
  office = workspaceSchema.parse(await made.json()).id;
  const created = await server.browser.post(`/api/workspaces/${home}/agents`, {
    personal: true,
    handle: "pixel",
    name: "Pixel",
    description: "",
    appearance: { hue: 10, pattern: "solid" },
    provider: "deepseek",
    model: "deepseek-chat",
    body: "Tu es Pixel.",
  });
  pixel = createAgentResponseSchema.parse(await created.json()).id;
  await server.runs.idle();
  owner = server.db.select({ id: user.id }).from(user).get()?.id ?? "";
  const board = boardsOf(server.db, office)[0]?.id ?? "";
  cardId = createCard(server.db, office, seat(office), {
    columnId: columnsOf(server.db, board)[0]?.id ?? "",
    title: "Trouver une adresse",
    assignees: [{ kind: "member", memberId: seat(office) }],
  }).id;
});
afterEach(() => server.cleanup());

test("the private conversation shows the cards given in another workspace", () => {
  const answer = boardTool(privately(home), "list_board", {});
  expect(JSON.parse(answer.text)).toMatchObject({
    otherWorkspaces: [
      {
        workspace: "Bureau",
        boards: [
          {
            cards: 1,
            assignedToYou: [{ id: cardId, title: "Trouver une adresse" }],
          },
        ],
      },
    ],
  });
});

test("the card's id is enough to read it and move it there", () => {
  const where = privately(home);
  expect(boardTool(where, "read_card", { id: cardId }).text).toContain(
    "Trouver une adresse",
  );
  const moved = boardTool(where, "update_card", { id: cardId, column: "Fait" });
  expect(moved).toMatchObject({
    failed: false,
    place: { workspaceId: office, agentMemberId: seat(office) },
  });
  expect(readCard(server.db, office, cardId).activity.at(-1)).toMatchObject({
    kind: "moved",
    memberId: seat(office),
  });
});

test("outside that conversation, other workspaces stay out of reach", () => {
  const { threadId: _private, ...room } = privately(home);
  for (const where of [room, privately(office)]) {
    const answer = boardTool(where, "list_board", {});
    expect(answer.text).not.toContain("otherWorkspaces");
  }
  expect(boardTool(room, "read_card", { id: cardId }).failed).toBe(true);
});

test("a workspace its owner left is no longer reached", () => {
  server.db
    .delete(member)
    .where(and(eq(member.userId, owner), eq(member.workspaceId, office)))
    .run();
  const answer = boardTool(privately(home), "read_card", { id: cardId });
  expect(answer.failed).toBe(true);
});
