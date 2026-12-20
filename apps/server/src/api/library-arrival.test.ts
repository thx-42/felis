// A file sent to one's personal agent is filed in its library, linked to the
// sender; a file sent to a workspace agent stays in its thread (D-300).
import {
  createAgentResponseSchema,
  dmResponseSchema,
  documentListSchema,
} from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { createSignedInApp } from "./testing.ts";
import { readingModel } from "./testing-documents.ts";
import { invoice } from "./testing-people-docs.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

function send(threadId: string, name: string, body: string) {
  return server.browser.get(`/api/threads/${threadId}/files`, {
    method: "POST",
    headers: { "content-type": "text/plain", "x-file-name": name },
    body,
  });
}

async function documentsOf(base: string) {
  return documentListSchema.parse(
    await (await server.browser.get(`${base}/documents`)).json(),
  ).documents;
}

test("only a file sent to one's personal agent is filed, linked to the sender", async () => {
  server = await createSignedInApp({
    modelFactory: () => readingModel(invoice([])),
  });
  const { ws, agentId: mokaId } = await workspaceWithMoka(server);
  const created = createAgentResponseSchema.parse(
    await (
      await server.browser.post(`/api/workspaces/${ws}/agents`, {
        personal: true,
        handle: "pixel",
        name: "Pixel",
        description: "",
        appearance: { hue: 10, pattern: "solid" },
        provider: "deepseek",
        model: "deepseek-chat",
        body: "Tu es Pixel.",
      })
    ).json(),
  );
  const dmOf = async (agentId: string) =>
    dmResponseSchema.parse(
      await (await server.browser.post(`/api/agents/${agentId}/dm`, {})).json(),
    ).threadId;
  const pixelThread = await dmOf(created.id);
  const mokaThread = await dmOf(mokaId);
  expect((await send(pixelThread, "bail.txt", "Bail")).status).toBe(201);
  expect((await send(mokaThread, "secret.txt", "Secret")).status).toBe(201);
  const personal = await documentsOf(`/api/agents/${created.id}/library`);
  expect(personal.map((doc) => doc.name)).toEqual(["bail.txt"]);
  expect(personal[0]?.people).toHaveLength(1);
  expect(await documentsOf(`/api/workspaces/${ws}/library`)).toEqual([]);
});
