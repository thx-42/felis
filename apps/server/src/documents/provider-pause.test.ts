import { APICallError, generateObject } from "ai";
import { MockLanguageModelV3 } from "ai/test";
import { expect, test, vi } from "vitest";
import { z } from "zod";
import { AppError } from "../errors.ts";
import { askAgainIfCut, whenProviderAnswers } from "./provider-pause.ts";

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

test("a spent subscription and a refusal without a delay both wait before asking again", async () => {
  const refusals = [
    new AppError("QUOTA_REACHED", "runs:errors.claudeQuotaReached"),
    new APICallError({
      message: "slow down",
      url: "https://model.test",
      requestBodyValues: {},
      statusCode: 429,
      responseHeaders: { "retry-after": "0" },
    }),
  ];
  for (const [index, refusal] of refusals.entries()) {
    const waited: number[] = [];
    const ask = vi.fn(() => Promise.reject(refusal));
    // Never settles here: it sleeps, which is what is checked.
    void whenProviderAnswers(`library-${index}`, ask, (_error, ms) =>
      waited.push(ms),
    );
    await vi.waitFor(() => expect(waited).toEqual([30_000]));
    expect(ask).toHaveBeenCalledOnce();
  }
});
