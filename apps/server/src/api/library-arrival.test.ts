// A file sent in a conversation is kept only when the agent judges it worth
// it: in the sender's private library by default, in the workspace's when
// they said so (D-359).

import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import type { LanguageModelV4 } from "@ai-sdk/provider";
import {
  createAgentResponseSchema,
  dmResponseSchema,
  documentListSchema,
  uploadSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { uploadPath } from "../chat/uploads.ts";
import { message, upload } from "../db/schema.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { scriptedModel, sequenceModel } from "../runs/testing.ts";
import { createSignedInApp } from "./testing.ts";
import { fixtures } from "./testing-documents.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

let model: LanguageModelV4 = scriptedModel(["Salut."]);

async function send(
  threadId: string,
  name: string,
  body: string | Uint8Array<ArrayBuffer>,
  type = "text/plain",
) {
  const sent = uploadSchema.parse(
    await (
      await server.browser.get(`/api/threads/${threadId}/files`, {
        method: "POST",
        headers: { "content-type": type, "x-file-name": name },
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

test("a damaged PDF never silences the agent, and a sent PDF is read only once", async () => {
  server = await createSignedInApp({ modelFactory: () => model });
  const { agentId } = await workspaceWithMoka(server);
  await server.runs.idle();
  const { threadId } = dmResponseSchema.parse(
    await (await server.browser.post(`/api/agents/${agentId}/dm`, {})).json(),
  );
  const answers = () =>
    server.db
      .select()
      .from(message)
      .where(eq(message.threadId, threadId))
      .all()
      .filter((row) => row.bodyMd === "C'est noté.").length;
  const pdf = "application/pdf";
  await postWith(threadId, await send(threadId, "bad.pdf", "%PDF-1.7 x", pdf));
  expect(answers()).toBe(1);
  const bytes = new Uint8Array(await readFile(join(fixtures, "two-pages.pdf")));
  const good = await send(threadId, "good.pdf", bytes, pdf);
  await postWith(threadId, good);
  expect(answers()).toBe(2);
  // Its text is known by now: the next turn no longer opens the file.
  const row = server.db.select().from(upload).where(eq(upload.id, good)).get();
  if (!row) throw new Error("missing upload");
  await rm(uploadPath(server.dataDir, row));
  const next = await send(threadId, "note.txt", "Merci");
  await postWith(threadId, next);
  expect(answers()).toBe(3);
});
