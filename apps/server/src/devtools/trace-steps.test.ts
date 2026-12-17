import { expect, test } from "vitest";
import type { Loaded, StepRow } from "./trace-load.ts";
import { type RunInfo, stepEntries } from "./trace-steps.ts";

function stepRow(overrides: Partial<StepRow>): StepRow {
  return {
    id: "step-1",
    runId: "run-1",
    threadId: "thread-1",
    startedAt: new Date(10_000),
    firstTokenAt: null,
    endedAt: new Date(10_500),
    instructionsHash: "h-inst",
    piecesHash: "h-pieces",
    toolsHash: "h-tools",
    messageHashes: [],
    responseHashes: [],
    reasoning: null,
    inputTokens: 100,
    cachedInputTokens: null,
    outputTokens: 20,
    reasoningTokens: null,
    finishReason: "stop",
    error: null,
    ...overrides,
  };
}

test("a missing earlier message blob does not drop or shift later images", () => {
  const imageMsg = {
    role: "user",
    content: [{ type: "file", mediaType: "image/png", data: "[100 bytes]" }],
  };
  const blobs = new Map<string, unknown>([
    ["h-inst", "System"],
    ["h-pieces", []],
    ["h-tools", []],
    ["h-image", imageMsg],
  ]);
  const loaded = {
    steps: [
      stepRow({ id: "s1", messageHashes: ["h-missing", "h-image"] }),
      stepRow({
        id: "s2",
        startedAt: new Date(12_000),
        messageHashes: ["h-missing", "h-image"],
      }),
    ],
    blobs,
  } as unknown as Loaded;
  const runs = new Map<string, RunInfo>([
    ["run-1", { id: "run-1", agent: "minou", model: "m", provider: "p" }],
  ]);

  const entries = stepEntries(loaded, runs);
  const images = entries.filter((entry) => entry.type === "IMAGE");
  // Seen once on step 1 despite the missing blob before it, and deduplicated on step 2.
  expect(images).toHaveLength(1);
  expect(images[0]).toMatchObject({ type: "IMAGE", mediaType: "image/png" });
});
