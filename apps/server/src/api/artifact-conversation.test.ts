// Each artifact has its own conversation, apart from where it was born (D-245).

import {
  artifactConversationSchema,
  artifactListSchema,
  createdRoomSchema,
  dmResponseSchema,
  dmsSchema,
  messagesSchema,
  sidebarSchema,
  threadProjectSchema,
  threadSchema,
} from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { type ScriptedStep, sequenceModel } from "../runs/testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

const page = {
  title: "Quittances",
  kind: "app",
  files: [
    {
      path: "index.html",
      content: "<!doctype html><body><h1>Quittances</h1></body>",
    },
  ],
};

async function setup() {
  const script = { current: sequenceModel([{ text: "Salut." }]) };
  server = await createSignedInApp({
    modelFactory: () => script.current.model,
  });
  const { ws, agentId } = await workspaceWithMoka(server);
  const { browser } = server;
  const read = async (path: string) => (await browser.get(path)).json();
  const say = async (threadId: string, steps: ScriptedStep[]) => {
    script.current = sequenceModel(steps);
    await browser.post(`/api/threads/${threadId}/messages`, {
      bodyMd: "Vas-y.",
    });
    await server.runs.idle();
    return script.current.prompts;
  };
  const makeIn = async (threadId: string) => {
    await say(threadId, [
      {
        tool: {
          name: "begin_artifact",
          input: { title: page.title, kind: page.kind, plan: "Une page." },
        },
      },
      { tool: { name: "create_artifact", input: page } },
      { text: "Voilà." },
    ]);
    const [made] = artifactListSchema.parse(
      await read(`/api/workspaces/${ws}/artifacts`),
    ).artifacts;
    if (!made) throw new Error("Moka made no artifact");
    return made;
  };
  const conversation = async (id: string) =>
    artifactConversationSchema.parse(
      await (
        await browser.post(`/api/artifacts/${id}/conversation`, {})
      ).json(),
    ).threadId;
  const said = async (threadId: string) =>
    messagesSchema.parse(await read(`/api/threads/${threadId}/messages`))
      .messages;
  return { ws, agentId, read, say, makeIn, conversation, said, script };
}

test("an artifact born in a private chat has its own conversation, apart from it", async () => {
  const { ws, agentId, read, say, makeIn, conversation, said, script } =
    await setup();
  const { browser } = server;
  const dm = dmResponseSchema.parse(
    await (await browser.post(`/api/agents/${agentId}/dm`, {})).json(),
  );
  const made = await makeIn(dm.threadId);
  expect(made.chatThreadId).toBeNull();
  const before = (await said(dm.threadId)).length;

  const own = await conversation(made.id);
  if (own === null) throw new Error("No conversation");
  expect(own).not.toBe(dm.threadId);
  expect(await conversation(made.id)).toBe(own);
  expect(await said(own)).toEqual([]);

  // What is asked there, Moka answers there, knowing which artifact it is.
  const prompts = await say(own, [
    {
      tool: {
        name: "edit_artifact",
        input: {
          artifact: made.slug,
          base_version: 1,
          edits: [
            { path: "index.html", old_text: "<h1>", new_text: "<h1 id='t'>" },
          ],
        },
      },
    },
    { text: "Fait." },
  ]);
  expect(JSON.stringify(prompts[0])).toContain(made.slug);
  expect(await read(`/api/artifacts/${made.id}`)).toMatchObject({
    artifact: { version: 2 },
  });

  // "Fix it" goes to the artifact's conversation, not to the private chat.
  script.current = sequenceModel([{ text: "Je regarde." }]);
  const sent = await browser.post(`/api/artifacts/${made.id}/problems`, {
    version: 2,
    problems: ["TypeError"],
  });
  expect(sent.status).toBe(204);
  await server.runs.idle();
  expect((await said(own)).at(-2)?.bodyMd).toContain("TypeError");
  expect(await said(dm.threadId)).toHaveLength(before);

  // Neither listed among the messages nor waiting on the artifacts page.
  const dms = dmsSchema.parse(await read("/api/dms")).dms;
  const threads = dms.find((entry) => entry.agentId === agentId)?.threads;
  expect(threads?.map((entry) => entry.id)).toEqual([dm.threadId]);
  expect(
    artifactListSchema.parse(await read(`/api/workspaces/${ws}/artifacts`))
      .making,
  ).toEqual([]);
  // Its address leads over the place the artifact was born in.
  expect(
    threadProjectSchema.parse(await read(`/api/threads/${own}/project`))
      .artifact,
  ).toEqual({ id: made.id, birthThreadId: dm.threadId });

  await browser.get(`/api/artifacts/${made.id}`, { method: "DELETE" });
  expect((await browser.get(`/api/threads/${own}/messages`)).status).toBe(404);
  expect(await said(dm.threadId)).toHaveLength(before);
});

test("in a room, it is read by the room, and answered by the artifact's maker", async () => {
  const { ws, read, say, makeIn, conversation, said } = await setup();
  const { browser } = server;
  const sidebar = async () =>
    sidebarSchema.parse(await read(`/api/workspaces/${ws}/sidebar`));
  const moka = (await sidebar()).members.find((entry) => entry.agentId);
  const room = createdRoomSchema.parse(
    await (
      await browser.post(`/api/workspaces/${ws}/rooms`, {
        name: "bureau",
        categoryId: null,
        principalAgentMemberId: moka?.id,
      })
    ).json(),
  );
  const made = await makeIn(room.threadId);
  const own = await conversation(made.id);
  if (own === null) throw new Error("No conversation");
  expect(own).not.toBe(room.threadId);
  const unread = async () => [
    (await sidebar()).rooms.find((entry) => entry.id === room.id)?.unread,
    await read("/api/me/room-unread"),
  ];
  const before = await unread();

  await say(own, [{ text: "Je m'en occupe." }]);
  expect((await said(own)).map((entry) => entry.authorMemberId)).toContain(
    moka?.id,
  );
  const found = (await sidebar()).rooms.find((entry) => entry.id === room.id);
  expect(found?.threads).toEqual([]);
  // Its answer there lights nothing up in the room.
  expect(await unread()).toEqual(before);
});

test("its birthplace deleted, its conversation is read over the chat's main one", async () => {
  const { agentId, read, makeIn, conversation } = await setup();
  const { browser } = server;
  const dm = dmResponseSchema.parse(
    await (await browser.post(`/api/agents/${agentId}/dm`, {})).json(),
  );
  const side = threadSchema.parse(
    await (await browser.post(`/api/threads/${dm.threadId}/new`, {})).json(),
  );
  const made = await makeIn(side.id);
  const own = await conversation(made.id);
  if (own === null) throw new Error("No conversation");
  const place = async () =>
    threadProjectSchema.parse(await read(`/api/threads/${own}/project`))
      .artifact;
  expect(await place()).toEqual({ id: made.id, birthThreadId: side.id });

  await browser.get(`/api/threads/${side.id}`, { method: "DELETE" });
  expect(await place()).toEqual({ id: made.id, birthThreadId: dm.threadId });
});
