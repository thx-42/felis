// An automation is talked over on its own page, apart from the messages (D-415).
import {
  threadProjectSchema,
  workflowConversationSchema,
  workflowDetailSchema,
  workflowGraphSchema,
} from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { thread } from "../db/schema.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { threadContext } from "../runs/prompt.ts";
import { sequenceModel } from "../runs/testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

const graph = workflowGraphSchema.parse({
  nodes: [{ id: "go", type: "manual", config: {} }],
  edges: [],
});

test("keeps one conversation per automation, off the chat list, gone with it", async () => {
  server = await createSignedInApp({
    modelFactory: () => sequenceModel([{ text: "Bonjour" }]).model,
  });
  const { ws, agentId } = await workspaceWithMoka(server);

  const base = `/api/workspaces/${ws}/workflows`;
  const saved = workflowDetailSchema.parse(
    await (
      await server.browser.post(base, {
        name: "Courrier",
        description: "",
        graph,
        active: false,
      })
    ).json(),
  );
  const path = `${base}/${saved.id}/conversation`;
  const read = async (answer: Response | Promise<Response>) =>
    workflowConversationSchema.parse(await (await answer).json()).conversation;

  expect(await read(server.browser.get(path))).toBeNull();
  const opened = await read(server.browser.post(path, { agentId }));
  expect(await read(server.browser.post(path, { agentId }))).toEqual(opened);
  expect(await read(server.browser.get(path))).toEqual(opened);

  const threadId = opened?.threadId ?? "";
  expect(threadContext(server.db, threadId).automation).toEqual({
    id: saved.id,
    name: "Courrier",
  });
  expect(
    threadProjectSchema.parse(
      await (
        await server.browser.get(`/api/threads/${threadId}/project`)
      ).json(),
    ).workflowId,
  ).toBe(saved.id);
  const making = await server.browser.get(`/api/workspaces/${ws}/artifacts`);
  expect(await making.text()).not.toContain(threadId);

  await server.browser.get(`${base}/${saved.id}`, { method: "DELETE" });
  const left = server.db.select({ id: thread.id }).from(thread).all();
  expect(left.map(({ id }) => id)).not.toContain(threadId);
});
