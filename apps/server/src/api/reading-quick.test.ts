import { APICallError } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { isNotNull } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { z } from "zod";
import { member } from "../db/schema.ts";
import { idle } from "../documents/reading-queue.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { askWithoutTools } from "../runs/toolless.ts";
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

test("a provider asking for a pause is asked twice, not until the time runs out", async () => {
  let calls = 0;
  const model = new MockLanguageModelV4({
    doGenerate: async () => {
      calls += 1;
      throw new APICallError({
        message: "slow down",
        url: "http://model.test",
        requestBodyValues: {},
        statusCode: 429,
        isRetryable: true,
        responseHeaders: { "retry-after-ms": "1" },
      });
    },
  });
  server = await createSignedInApp({ modelFactory: () => model });
  const { ws } = await workspaceWithMoka(server);
  const agentMember = server.db
    .select({ id: member.id })
    .from(member)
    .where(isNotNull(member.agentId))
    .get();
  calls = 0;
  await expect(
    askWithoutTools(
      {
        db: server.db,
        vault: server.vault,
        modelFactory: () => model,
      } as never,
      {
        workspaceId: ws,
        agentMemberId: agentMember?.id ?? "",
        instructions: "",
        message: "note",
        schema: z.object({}),
        locale: "fr",
        quick: true,
        signal: AbortSignal.timeout(5_000),
      },
    ),
  ).rejects.toThrow();
  expect(calls).toBe(2);
});
