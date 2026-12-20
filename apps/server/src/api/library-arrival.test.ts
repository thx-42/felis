// A file sent in a conversation is kept only when the agent judges it worth
// it: in the sender's private library by default, in the workspace's when
// they said so (D-304).

import type { LanguageModelV4 } from "@ai-sdk/provider";
import {
  createAgentResponseSchema,
  dmResponseSchema,
  documentListSchema,
  uploadSchema,
} from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { scriptedModel, sequenceModel } from "../runs/testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

let model: LanguageModelV4 = scriptedModel(["Salut."]);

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

async function postWith(threadId: string, file: string, keep?: object) {
  model = sequenceModel([
    ...(keep ? [{ tool: { name: "keep_file", input: keep } }] : []),
    { text: "C'est noté." },
  ]).model;
  const posted = await server.browser.post(
    `/api/threads/${threadId}/messages`,
    {
      bodyMd: "Voici",
      mentions: { files: [file] },
    },
  );
  expect(posted.status).toBe(201);
  await server.runs.idle();
}

async function documentsOf(base: string) {
  return documentListSchema
    .parse(await (await server.browser.get(`${base}/documents`)).json())
    .documents.map((doc) => doc.name);
}

test("the agent keeps a paper privately, shares one when told, and leaves a question's photo", async () => {
  server = await createSignedInApp({ modelFactory: () => model });
  const { ws, agentId: mokaId } = await workspaceWithMoka(server);
  const pixel = createAgentResponseSchema.parse(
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
  await server.runs.idle();
  const dmOf = async (agentId: string) =>
    dmResponseSchema.parse(
      await (await server.browser.post(`/api/agents/${agentId}/dm`, {})).json(),
    ).threadId;
  const mokaThread = await dmOf(mokaId);
  const personal = `/api/agents/${pixel.id}/library`;
  const shared = `/api/workspaces/${ws}/library`;

  await postWith(mokaThread, await send(mokaThread, "bail.txt", "Bail"), {
    name: "bail.txt",
  });
  await postWith(mokaThread, await send(mokaThread, "photo.txt", "Une prise"));
  await postWith(mokaThread, await send(mokaThread, "devis.txt", "Devis"), {
    name: "devis.txt",
    shared: true,
  });
  expect(await documentsOf(personal)).toEqual(["bail.txt"]);
  expect(await documentsOf(shared)).toEqual(["devis.txt"]);
});
