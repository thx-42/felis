import { liveRunSchema } from "@felis/shared";
import { expect, test } from "vitest";
import {
  elapsedSeconds,
  firstTokenSeconds,
  phaseKey,
  pickRun,
  speedSample,
} from "./live-model.ts";

const startedAt = Date.UTC(2026, 11, 17, 14, 0, 0);

function run(overrides: Record<string, unknown> = {}) {
  return liveRunSchema.parse({
    runId: "run-1",
    threadId: "thread-1",
    title: "Build nightly cassé",
    channel: "dev",
    agent: "minou",
    model: "deepseek-v4.1-flash",
    startedAt,
    step: 7,
    stepStartedAt: startedAt + 1000,
    firstTokenAt: null,
    phase: "waiting",
    tool: null,
    blocks: [],
    outputTokens: 0,
    composition: {
      system: 3100,
      tools: 9800,
      context: 4100,
      messages: 2600,
      results: 21600,
      images: 0,
    },
    canStop: true,
    ...overrides,
  });
}

test("phaseKey names each phase and prefers a running tool", () => {
  for (const phase of ["waiting", "thinking", "writing", "calling"] as const) {
    expect(phaseKey(run({ phase }))).toBe(phase);
  }
  expect(
    phaseKey(
      run({
        phase: "calling",
        tool: { name: "web_fetch", startedAt: startedAt + 5000 },
      }),
    ),
  ).toBe("tool");
});

test("elapsedSeconds formats durations with Intl units in the locale", () => {
  const fr = elapsedSeconds(startedAt, startedAt + 4200, "fr");
  expect(fr.replace(/\s/g, " ")).toBe("4,2 s");
  const en = elapsedSeconds(startedAt, startedAt + 4200, "en");
  expect(en.replace(/\s/g, " ")).toBe("4.2 sec");
  expect(
    elapsedSeconds(startedAt + 5000, startedAt, "fr").replace(/\s/g, " "),
  ).toBe("0 s");
});

test("firstTokenSeconds is null before the first token then measures the wait", () => {
  expect(firstTokenSeconds(run())).toBeNull();
  const streaming = run({
    phase: "writing",
    firstTokenAt: startedAt + 2900,
    blocks: [{ kind: "text", text: "J'ai trouvé" }],
  });
  expect(firstTokenSeconds(streaming)).toBeCloseTo(1.9);
});

test("speedSample counts tokens per second between two samples", () => {
  expect(speedSample({ at: 1000, tokens: 10 }, { at: 3000, tokens: 130 })).toBe(
    60,
  );
  expect(speedSample({ at: 1000, tokens: 10 }, { at: 1000, tokens: 130 })).toBe(
    0,
  );
  expect(speedSample({ at: 2000, tokens: 10 }, { at: 1000, tokens: 130 })).toBe(
    0,
  );
});

test("pickRun keeps the selected run while present and falls back to the first", () => {
  const first = run({ runId: "a" });
  const second = run({
    runId: "b",
    agent: "pixel",
    model: "kimi-k3",
    tool: { name: "git_push", startedAt: startedAt + 7000 },
  });
  expect(pickRun([first, second], "b")?.runId).toBe("b");
  expect(pickRun([first, second], "gone")?.runId).toBe("a");
  expect(pickRun([first, second], null)?.runId).toBe("a");
  expect(pickRun([], "a")).toBeUndefined();
});
