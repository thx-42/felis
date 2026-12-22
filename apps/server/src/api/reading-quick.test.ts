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

/** Uploads a note read by a model, and returns what each call asked of it. */
async function readWith(refusesEffort: boolean) {
  const answer = readingModel({
    type: "Note",
    date: null,
    summary: "Un fichier texte.",
    data: [],
    parties: [],
    followUp: null,
  });
  const asked: unknown[] = [];
  const model = new MockLanguageModelV4({
    doGenerate: async (options) => {
      const effort = options.providerOptions?.openaiCompatible?.reasoningEffort;
      if (JSON.stringify(options.prompt).includes("note.txt")) {
        asked.push(effort);
        if (effort && refusesEffort)
          throw new APICallError({
            message: "reasoning_effort is not supported",
            url: "http://model.test",
            requestBodyValues: {},
            statusCode: 400,
          });
      }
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
  return { asked, list: await list.json() };
}

test("a file is read without reasoning", async () => {
  const { asked, list } = await readWith(false);
  expect(asked).toEqual(["none"]);
  expect(list).toMatchObject({ documents: [{ type: "Note" }] });
});

test("a model that must reason is asked again and still reads", async () => {
  const { asked, list } = await readWith(true);
  expect(asked).toEqual(["none", undefined]);
  expect(list).toMatchObject({ documents: [{ type: "Note" }] });
});
