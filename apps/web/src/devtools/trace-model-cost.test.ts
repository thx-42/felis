import { devtoolsTraceSchema } from "@felis/shared";
import { expect, test } from "vitest";
import { buildTrace } from "./trace-model.ts";

const start = Date.UTC(2026, 11, 17, 14, 1, 0);

function traceWith(costs: (number | undefined)[]) {
  const base = {
    at: start,
    durationMs: null,
    runId: "run1",
    tokens: null,
    category: null,
    content: null,
    raw: null,
  };
  return devtoolsTraceSchema.parse({
    threadId: "thread-1",
    title: "Coût",
    channel: null,
    version: "0.5.0-nightly.202612170210",
    runs: [],
    entries: costs.map((costUsd, index) => ({
      ...base,
      id: `e${index}`,
      type: "REQUEST",
      index: index + 1,
      model: "deepseek-chat",
      provider: "deepseek",
      inputTokens: 100,
      cachedInputTokens: 0,
      outputTokens: 20,
      reasoningTokens: null,
      finishReason: "stop",
      composition: {
        system: 100,
        tools: 0,
        context: 0,
        messages: 0,
        results: 0,
        images: 0,
      },
      measured: true,
      error: null,
      ...(costUsd === undefined ? {} : { costUsd }),
    })),
  });
}

test("request costs add up to the trace total when their price is known", () => {
  expect(buildTrace(traceWith([0.25, 0.5]), 128000).costUsd).toBeCloseTo(0.75);
  expect(buildTrace(traceWith([0.25, undefined]), 128000).costUsd).toBeCloseTo(
    0.25,
  );
});

test("a trace whose requests have no known price shows no cost", () => {
  expect(
    buildTrace(traceWith([undefined, undefined]), 128000).costUsd,
  ).toBeNull();
  expect(buildTrace(traceWith([]), 128000).costUsd).toBeNull();
});
