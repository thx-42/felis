import { documentListSchema } from "@felis/shared";
import { APICallError } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { afterEach, expect, test } from "vitest";
import { idle } from "../documents/reading-queue.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { createSignedInApp } from "./testing.ts";
import { readingModel, upload } from "./testing-documents.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(async () => {
  await idle();
  await server.cleanup();
});

test("a file waits out a provider refusal instead of failing", async () => {
  const answer = readingModel({
    type: "Note",
    date: null,
    summary: "Un fichier texte.",
    data: [],
    parties: [],
    followUp: null,
  });
  let refusals = 2;
  const model = new MockLanguageModelV4({
    doGenerate: async (options) => {
      if (JSON.stringify(options.prompt).includes("note.txt") && refusals-- > 0)
        throw new APICallError({
          message: "quota reached",
          url: "http://model.test",
          requestBodyValues: {},
          statusCode: 429,
          isRetryable: false,
          responseHeaders: { "retry-after": "0.01" },
        });
      return answer.doGenerate(options);
    },
  });
  server = await createSignedInApp({ modelFactory: () => model });
  const { ws } = await workspaceWithMoka(server);
  const base = `/api/workspaces/${ws}/library`;
  const bytes = new TextEncoder().encode("Bonjour");
  await upload(server.browser, base, "note.txt", "text/plain", bytes);
  await idle();
  const list = await server.browser.get(`${base}/documents`);
  expect(documentListSchema.parse(await list.json()).documents).toMatchObject([
    { status: "read", type: "Note", problem: null },
  ]);
});
