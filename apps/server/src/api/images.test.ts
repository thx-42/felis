// Images joined to a message reach the models that read them (tranche 8).
import {
  createAgentResponseSchema,
  threadStateSchema,
  uploadSchema,
  workspaceSchema,
} from "@felis/shared";
import { APICallError, simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { afterEach, expect, test } from "vitest";
import { newId } from "../db/id.ts";
import { provider } from "../db/schema.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};

/** A model that keeps its prompts; text-only ones refuse a file part. */
function model(readsImages: boolean) {
  const prompts: string[] = [];
  const mock = new MockLanguageModelV4({
    doStream: async ({ prompt }) => {
      const sent = JSON.stringify(prompt);
      prompts.push(sent);
      if (!readsImages && sent.includes('"type":"file"')) {
        throw new APICallError({
          message: "image input is not supported",
          url: "https://example.test/v1/chat/completions",
          requestBodyValues: {},
          statusCode: 400,
        });
      }
      return {
        stream: simulateReadableStream({
          initialDelayInMs: null,
          chunkDelayInMs: null,
          chunks: [
            { type: "text-start" as const, id: "t" },
            { type: "text-delta" as const, id: "t", delta: "Vu." },
            { type: "text-end" as const, id: "t" },
            {
              type: "finish" as const,
              finishReason: { unified: "stop" as const, raw: "stop" },
              usage,
            },
          ],
        }),
      };
    },
  });
  return { mock, prompts };
}

// The 8-byte PNG signature and an empty IHDR: enough to be sniffed as PNG.
const png = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44,
  0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0,
]);

async function sendPicture(readsImages: boolean) {
  const { mock, prompts } = model(readsImages);
  server = await createSignedInApp({ modelFactory: () => mock });
  const ws = workspaceSchema.parse(
    await (
      await server.browser.post("/api/workspaces", {
        name: "Maison",
        icon: "M",
        locale: "fr",
        timezone: "Europe/Paris",
      })
    ).json(),
  ).id;
  server.db
    .insert(provider)
    .values({
      id: newId(),
      workspaceId: ws,
      preset: "deepseek",
      name: "deepseek",
      baseUrl: "https://example.test/v1",
      apiKeyRef: server.vault.set(ws, "key", "sk-secret"),
    })
    .run();
  const created = createAgentResponseSchema.parse(
    await (
      await server.browser.post(`/api/workspaces/${ws}/agents`, {
        handle: "moka",
        name: "Moka",
        description: "",
        appearance: { hue: 240, pattern: "solid" },
        provider: "deepseek",
        model: "deepseek-chat",
        body: "Tu es Moka.",
      })
    ).json(),
  );
  const threadId = created.threadId ?? "";
  await server.runs.idle();
  const sent = uploadSchema.parse(
    await (
      await server.browser.get(`/api/threads/${threadId}/files`, {
        method: "POST",
        headers: { "content-type": "image/png", "x-file-name": "chat.png" },
        body: png,
      })
    ).json(),
  );
  prompts.length = 0;
  await server.browser.post(`/api/threads/${threadId}/messages`, {
    bodyMd: "Regarde #chat.png",
    mentions: { files: [sent.id] },
  });
  await server.runs.idle();
  const state = threadStateSchema.parse(
    await (
      await server.browser.get(`/api/threads/${threadId}/messages`)
    ).json(),
  );
  return { prompts, last: state.messages.at(-1)?.bodyMd };
}

test("a joined picture reaches the model as an image", async () => {
  const { prompts, last } = await sendPicture(true);
  expect(prompts).toHaveLength(1);
  expect(prompts[0]).toContain('"mediaType":"image/png"');
  expect(last).toBe("Vu.");
});

test("a model that refuses images gets the same turn without them", async () => {
  const { prompts, last } = await sendPicture(false);
  expect(prompts).toHaveLength(2);
  expect(prompts[1]).not.toContain('"type":"file"');
  expect(prompts[1]).toContain("chat.png");
  expect(last).toBe("Vu.");
});
