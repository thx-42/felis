import { generateObject } from "ai";
import { MockLanguageModelV3 } from "ai/test";
import { expect, test } from "vitest";
import { z } from "zod";
import { askAgainIfCut } from "./provider-pause.ts";

test("an answer cut before its end is asked for once more, and only once", async () => {
  const run = async (answers: string[]) => {
    let calls = 0;
    const model = new MockLanguageModelV3({
      doGenerate: async () => ({
        content: [{ type: "text", text: answers[calls++] ?? "" }],
        finishReason: { unified: "stop", raw: "stop" },
        usage: {
          inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
          outputTokens: { total: 1, text: 1, reasoning: 0 },
        },
        warnings: [],
      }),
    });
    const schema = z.object({ type: z.string() });
    const answer = askAgainIfCut(
      async () =>
        (await generateObject({ model, schema, prompt: "read" })).object,
    ).catch(() => "failed");
    return [await answer, calls];
  };
  expect(await run(['{"type":"inv', '{"type":"invoice"}'])).toEqual([
    { type: "invoice" },
    2,
  ]);
  expect(await run(['{"type":"inv', '{"type":', "{}"])).toEqual(["failed", 2]);
});
