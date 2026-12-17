import { pino } from "pino";
import { expect, test } from "vitest";
import { createTestDatabase } from "../db/testing.ts";
import { createDevtoolsRecorder, withoutBytes } from "./recorder.ts";

test("a picture sent to a model is kept as its size, never its bytes", () => {
  const base64 = "A".repeat(4000);
  const longText = "x".repeat(800);
  const message = {
    role: "user",
    content: [
      { type: "text", text: "Regarde." },
      { type: "file", mediaType: "image/png", data: new Uint8Array(2048) },
      { type: "file", mediaType: "image/jpeg", data: base64 },
      { type: "file", mediaType: "image/png", data: "AAAA" },
      { type: "image", image: `data:image/png;base64,${base64}` },
      { type: "image", image: "https://example.test/cat.png" },
      { type: "tool-result", output: { data: longText } },
    ],
  };
  expect(withoutBytes(message)).toEqual({
    role: "user",
    content: [
      { type: "text", text: "Regarde." },
      { type: "file", mediaType: "image/png", data: "[2048 bytes]" },
      { type: "file", mediaType: "image/jpeg", data: "[3000 bytes]" },
      { type: "file", mediaType: "image/png", data: "[3 bytes]" },
      { type: "image", image: "[3000 bytes]" },
      { type: "image", image: "https://example.test/cat.png" },
      { type: "tool-result", output: { data: longText } },
    ],
  });
});

test("a failing blob write during finish is logged and never throws", async () => {
  const { db, cleanup } = await createTestDatabase();
  const warnings: string[] = [];
  const logger = pino(
    { level: "warn" },
    { write: (line: string) => void warnings.push(line) },
  );
  const recorder = createDevtoolsRecorder(db, logger);
  const trace = await recorder.begin(
    { runId: "missing-run", threadId: "thread-1", agentMemberId: "member-1" },
    { instructions: "Hi", messages: [], tools: {}, pieces: [] },
  );
  // Closing the database makes storing response blobs fail inside finish().
  await cleanup();
  expect(() =>
    trace.finish({
      inputTokens: 10,
      cachedInputTokens: undefined,
      outputTokens: 5,
      reasoningTokens: undefined,
      finishReason: "stop",
      response: [{ role: "assistant", content: "Done." }],
    }),
  ).not.toThrow();
  expect(warnings.some((line) => line.includes("the end of a step"))).toBe(
    true,
  );
});
