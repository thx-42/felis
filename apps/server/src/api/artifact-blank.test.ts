// A human starts a design by hand, on an empty board (D-236).
import {
  artifactListSchema,
  canvasSchema,
  dmResponseSchema,
} from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

test("a human starts an empty design in a private conversation", async () => {
  server = await createSignedInApp();
  const { ws, agentId } = await workspaceWithMoka(server);
  const dm = dmResponseSchema.parse(
    await (await server.browser.post(`/api/agents/${agentId}/dm`, {})).json(),
  );
  const path = `/api/threads/${dm.threadId}/designs`;
  const body = { title: "Affiche", format: "phone" };
  expect((await server.browser.post(path, body)).status).toBe(201);
  const { artifacts } = artifactListSchema.parse(
    await (await server.browser.get(`/api/workspaces/${ws}/artifacts`)).json(),
  );
  expect(artifacts).toMatchObject([
    {
      title: "Affiche",
      kind: "design",
      visibility: "private",
      threadId: dm.threadId,
      authorMemberId: null,
    },
  ]);
  // The list alone is enough to draw its thumbnail.
  const canvas = await server.app.request(
    `${artifacts[0]?.contentUrl}canvas.json`,
  );
  expect(canvasSchema.parse(await canvas.json()).boards).toMatchObject([
    { file: "board.html", w: 390, h: 844 },
  ]);
  const refused = await server.browser.post(path, { ...body, format: "huge" });
  expect(refused.status).toBe(400);
});
