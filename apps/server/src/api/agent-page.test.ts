// An agent's page: the artifact it draws, who may read it, and its real figures.
import {
  agentPageSchema,
  artifactListSchema,
  boardSchema,
  boardsSchema,
  cardDetailSchema,
  dmResponseSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { member, workspace } from "../db/schema.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { type ScriptedStep, sequenceModel } from "../runs/testing.ts";
import { addMember, send } from "./gateway-testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

const files = [
  {
    path: "index.html",
    content: "<!doctype html><html><body><h1>Ma page</h1></body></html>",
  },
];

async function setUp() {
  const script = { current: sequenceModel([{ text: "Salut." }]) };
  server = await createSignedInApp({
    modelFactory: () => script.current.model,
  });
  const found = await workspaceWithMoka(server);
  const moka =
    server.db
      .select({ id: member.id })
      .from(member)
      .where(eq(member.agentId, found.agentId))
      .get()?.id ?? "";
  const dm = dmResponseSchema.parse(
    await (
      await server.browser.post(`/api/agents/${found.agentId}/dm`, {})
    ).json(),
  );
  const readPage = async (browser = server.browser) =>
    agentPageSchema.parse(
      await (await browser.get(`/api/agents/${found.agentId}/page`)).json(),
    );
  const talk = async (steps: ScriptedStep[]) => {
    script.current = sequenceModel(steps);
    await server.browser.post(`/api/threads/${dm.threadId}/messages`, {
      bodyMd: "Vas-y.",
    });
    await server.runs.idle();
  };
  return { ...found, moka, dm, script, readPage, talk };
}

test("my_page makes the artifact the agent's page, following its visibility", async () => {
  const { ws, readPage, talk } = await setUp();
  await talk([
    {
      tool: {
        name: "begin_artifact",
        input: { title: "Ma page", kind: "app" },
      },
    },
    {
      tool: {
        name: "create_artifact",
        input: { title: "Ma page", kind: "app", files, my_page: true },
      },
    },
    { text: "Voilà." },
  ]);
  const listed = artifactListSchema.parse(
    await (await server.browser.get(`/api/workspaces/${ws}/artifacts`)).json(),
  ).artifacts;
  const made = listed.find((one) => one.title === "Ma page");
  if (!made) throw new Error("Moka made no page");
  expect(made.visibility).toBe("private");
  expect((await readPage()).artifactId).toBe(made.id);

  const lea = await addMember(server, ws);
  expect((await readPage(lea)).artifactId).toBeNull();
  expect((await lea.get(`/api/artifacts/${made.id}`)).status).toBe(404);

  await server.browser.get(`/api/artifacts/${made.id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ visibility: "workspace" }),
  });
  expect((await readPage(lea)).artifactId).toBe(made.id);
  expect((await lea.get(`/api/artifacts/${made.id}`)).status).toBe(200);
});

test("figures count real tasks and answers, not another member's", async () => {
  const { ws, humanId, moka, readPage, talk } = await setUp();
  const before = (await readPage()).stats;
  const [board] = boardsSchema.parse(
    await (await server.browser.get(`/api/workspaces/${ws}/boards`)).json(),
  ).boards;
  if (!board) throw new Error("missing board");
  const boardView = boardSchema.parse(
    await (
      await server.browser.get(`/api/workspaces/${ws}/boards/${board.id}`)
    ).json(),
  );
  const [todo, doing, , done] = boardView.columns;
  if (!todo || !doing || !done) throw new Error("missing columns");
  const card = async (columnId: string, assignee: string) =>
    cardDetailSchema.parse(
      await (
        await send(
          server.browser,
          `/api/workspaces/${ws}/board/cards`,
          "POST",
          {
            columnId,
            title: "Préparer la page",
            assignees: [{ kind: "member", memberId: assignee }],
          },
        )
      ).json(),
    );
  const moved = await card(todo.id, moka);
  await send(
    server.browser,
    `/api/workspaces/${ws}/board/cards/${moved.id}`,
    "PATCH",
    { move: { columnId: done.id, index: 0 } },
  );
  await card(doing.id, moka);
  await card(todo.id, humanId);
  await talk([{ text: "Je réponds." }]);
  // The board keeps its French columns when the workspace changes language.
  server.db.update(workspace).set({ locale: "en" }).run();
  const after = (await readPage()).stats;
  expect(after.tasksDoneThisMonth).toBe(1);
  expect(after.tasksInProgress).toBe(1);
  expect(after.answersThisMonth).toBe(before.answersThisMonth + 1);
});
