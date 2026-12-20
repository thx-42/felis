// A file sent to one's personal agent is filed in its library, linked to the
// sender; a file sent to a workspace agent stays in its thread (D-300).
import {
  createAgentResponseSchema,
  dmResponseSchema,
  documentListSchema,
  uploadSchema,
} from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { createSignedInApp } from "./testing.ts";
import { readingModel } from "./testing-documents.ts";
import { invoice } from "./testing-people-docs.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

async function send(threadId: string, name: string, body: string) {
  const sent = uploadSchema.parse(
    await (
      await server.browser.get(`/api/threads/${threadId}/files`, {
        method: "POST",
        headers: { "content-type": "text/plain", "x-file-name": name },
        body,
      })
    ).json(),
  );
  return sent.id;
}

function post(threadId: string, files: string[]) {
  return server.browser.post(`/api/threads/${threadId}/messages`, {
    bodyMd: "Voici",
    mentions: { files },
  });
}

async function documentsOf(base: string) {
  return documentListSchema.parse(
    await (await server.browser.get(`${base}/documents`)).json(),
  ).documents;
}

test("only a file sent to one's personal agent is filed, once, when the message goes", async () => {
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
  const pixelBase = `/api/agents/${created.id}/library`;
  const bail = await send(pixelThread, "bail.txt", "Bail");
  await send(pixelThread, "brouillon.txt", "Jamais envoyé");
  expect(await documentsOf(pixelBase)).toEqual([]);
  expect((await post(pixelThread, [bail])).status).toBe(201);
  expect((await post(pixelThread, [bail])).status).toBe(201);
  const secret = await send(mokaThread, "secret.txt", "Secret");
  expect((await post(mokaThread, [secret])).status).toBe(201);
  await server.runs.idle();
  const personal = await documentsOf(pixelBase);
  expect(personal.map((doc) => doc.name)).toEqual(["bail.txt"]);
  expect(personal[0]?.people).toHaveLength(1);
  expect(await documentsOf(`/api/workspaces/${ws}/library`)).toEqual([]);
});
