// An agent reads and writes the workspace board through its six tools (D-132).
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { goal as goalTable, member } from "../db/schema.ts";
import { insertGoal } from "../goals/goal-store.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { boardsOf, createBoard } from "./board-boards.ts";
import { readBoard, readCard } from "./board-read.ts";
import { boardTool } from "./board-tools.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

async function setUp() {
  server = await createSignedInApp();
  const { ws, agentId } = await workspaceWithMoka(server);
  const mokaId =
    server.db
      .select({ id: member.id })
      .from(member)
      .where(eq(member.agentId, agentId))
      .get()?.id ?? "";
  const boardId = boardsOf(server.db, ws)[0]?.id ?? "";
  return {
    ws,
    boardId,
    mokaId,
    where: { db: server.db, workspaceId: ws, agentMemberId: mokaId },
  };
}

test("a new board shows its four columns with the description agents read", async () => {
  const { where } = await setUp();
  const answer = boardTool(where, "list_board", {});
  expect(answer.failed).toBe(false);
  const board = JSON.parse(answer.text) as {
    board: string;
    columns: { name: string; description: string; cards: unknown[] }[];
  };
  expect(board.board).toBe("Général");
  expect(board.columns.map((column) => column.name)).toEqual([
    "À faire",
    "En cours",
    "À tester",
    "Fait",
  ]);
  expect(board.columns[0]?.description).toBe(
    "Prête à être prise : personne n'a commencé.",
  );
  expect(board.columns[0]?.cards).toEqual([]);
});

test("the agent creates a card in a column named in any case, assigned to itself", async () => {
  const { ws, boardId, mokaId, where } = await setUp();
  const answer = boardTool(where, "create_card", {
    column: "à FAIRE",
    title: "Ranger les photos",
    members: ["@moka"],
  });
  expect(answer.failed).toBe(false);
  expect(answer.cardId).toBeTruthy();
  expect(answer.text).toContain(answer.cardId ?? "");
  expect(answer.added).toEqual([{ kind: "member", memberId: mokaId }]);
  const board = readBoard(server.db, ws, boardId, false);
  expect(board.cards).toMatchObject([
    {
      id: answer.cardId,
      title: "Ranger les photos",
      assignees: [{ kind: "member", memberId: mokaId }],
    },
  ]);
});

test("the agent moves a card, ticks its checklist and archives it", async () => {
  const { ws, boardId, mokaId, where } = await setUp();
  const created = boardTool(where, "create_card", {
    column: "À faire",
    title: "Publier le guide",
    description: "- [ ] écrire\n- [ ] relire",
  });
  const doing = readBoard(server.db, ws, boardId, false).columns[1];
  const answer = boardTool(where, "update_card", {
    id: created.cardId,
    column: "En cours",
    position: 0,
    description: "- [x] écrire\n- [ ] relire",
    archived: true,
  });
  expect(answer.failed).toBe(false);
  const card = readCard(server.db, ws, created.cardId ?? "");
  expect(card.columnId).toBe(doing?.id);
  expect(card.archived).toBe(true);
  expect(card.checklist).toEqual({ done: 1, total: 2 });
  expect(card.activity).toContainEqual(
    expect.objectContaining({
      kind: "moved",
      memberId: mokaId,
      from: "À faire",
      to: "En cours",
    }),
  );
});

test("a comment shows the agent as its author", async () => {
  const { ws, mokaId, where } = await setUp();
  const created = boardTool(where, "create_card", {
    column: "À faire",
    title: "Relire",
  });
  const answer = boardTool(where, "comment_card", {
    id: created.cardId,
    body: "**Fait** : relu ce matin.",
  });
  expect(answer.failed).toBe(false);
  const card = readCard(server.db, ws, created.cardId ?? "");
  expect(card.activity.at(-1)).toMatchObject({
    kind: "comment",
    memberId: mokaId,
    body: "**Fait** : relu ce matin.",
  });
});

test("an unknown column fails and names the columns that exist", async () => {
  const { ws, boardId, where } = await setUp();
  const answer = boardTool(where, "create_card", {
    column: "Ailleurs",
    title: "Perdue",
  });
  expect(answer.failed).toBe(true);
  expect(answer.text).toContain("Ailleurs");
  expect(answer.text).toContain("À faire");
  expect(answer.text).toContain("Fait");
  expect(readBoard(server.db, ws, boardId, false).cards).toEqual([]);
});

test("deleting a card detaches its closed goals instead of deleting them", async () => {
  const { ws, mokaId, where } = await setUp();
  const created = boardTool(where, "create_card", {
    column: "À faire",
    title: "Objectif terminé",
  });
  const goal = insertGoal(server.db, {
    workspaceId: ws,
    title: "Objectif terminé",
    objective: "Faire le travail.",
    criteria: ["C'est fait"],
    inCharge: { memberId: mokaId, groupId: null },
    by: mokaId,
    requesterUserId: null,
    status: "done",
    cardId: created.cardId,
  });
  const deleted = boardTool(where, "delete_card", { id: created.cardId });
  expect(deleted.failed).toBe(false);
  expect(
    server.db
      .select({ cardId: goalTable.cardId })
      .from(goalTable)
      .where(eq(goalTable.id, goal.id))
      .get(),
  ).toEqual({ cardId: null });
});

test("a board name picks the board; a repeated column name is ambiguous", async () => {
  const { ws, where } = await setUp();
  const project = createBoard(server.db, ws, { name: "Projet B" });
  const created = boardTool(where, "create_card", {
    board: "projet b",
    column: "En cours",
    title: "Doc",
  });
  expect(created.failed).toBe(false);
  expect(
    readBoard(server.db, ws, project, false).cards.map((card) => card.title),
  ).toEqual(["Doc"]);

  const ambiguous = boardTool(where, "create_card", {
    column: "À faire",
    title: "Perdue",
  });
  expect(ambiguous.failed).toBe(true);
  expect(ambiguous.text).toContain("Général");
  expect(ambiguous.text).toContain("Projet B");
});

test("list_board without a board lists every board and asks which one", async () => {
  const { ws, where } = await setUp();
  createBoard(server.db, ws, { name: "Projet B" });
  const answer = boardTool(where, "list_board", {});
  expect(answer.failed).toBe(false);
  const menu = JSON.parse(answer.text) as {
    boards: { id: string; name: string; cards: number }[];
    hint: string;
  };
  expect(menu.boards.map((board) => board.name)).toEqual([
    "Général",
    "Projet B",
  ]);
  expect(menu.boards[0]?.cards).toBe(0);
  expect(menu.hint).toContain("list_board");
});
