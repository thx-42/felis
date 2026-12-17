import { expect, test } from "vitest";
import { blockLimit, createLiveHub, outputTokens } from "./live.ts";
import { emptyComposition } from "./trace-sizes.ts";

const start = {
  runId: "run-1",
  threadId: "thread-1",
  title: "Build nightly cassé",
  channel: "dev",
  agent: "minou",
  model: "deepseek-v4.1-flash",
  composition: { ...emptyComposition(), system: 3100 },
};

function hub() {
  let now = 1_000;
  const live = createLiveHub(() => now);
  return { live, tick: (ms: number) => (now += ms) };
}

test("a step's stream becomes reasoning, text and a tool input as they arrive", () => {
  const { live, tick } = hub();
  live.stepStarted(start);
  expect(live.entries()[0]).toMatchObject({ phase: "waiting", step: 1 });
  tick(400);
  live.streamed("run-1", { type: "reasoning-delta", id: "r", text: "Je lis " });
  live.streamed("run-1", { type: "reasoning-delta", id: "r", text: "le log." });
  live.streamed("run-1", { type: "text-delta", id: "t", text: "Trouvé." });
  live.streamed("run-1", {
    type: "tool-input-start",
    id: "c1",
    toolName: "web_fetch",
  });
  live.streamed("run-1", {
    type: "tool-input-delta",
    id: "c1",
    delta: '{"url":"https://example.test"}',
  });
  const [entry] = live.entries();
  expect(entry?.firstTokenAt).toBe(1_400);
  expect(entry?.phase).toBe("calling");
  expect(entry?.blocks).toEqual([
    { kind: "think", text: "Je lis le log." },
    { kind: "text", text: "Trouvé." },
    {
      kind: "call",
      tool: "web_fetch",
      input: '{"url":"https://example.test"}',
      done: false,
    },
  ]);
  live.streamed("run-1", {
    type: "tool-call",
    toolCallId: "c1",
    toolName: "web_fetch",
    input: { url: "https://example.test" },
  });
  expect(live.entries()[0]?.blocks[2]).toMatchObject({ done: true });
});

test("a call that comes whole still shows its input", () => {
  const { live } = hub();
  live.stepStarted(start);
  live.streamed("run-1", {
    type: "tool-call",
    toolCallId: "c2",
    toolName: "list_skills",
    input: {},
  });
  expect(live.entries()[0]?.blocks).toEqual([
    { kind: "call", tool: "list_skills", input: "{}", done: true },
  ]);
});

test("a run goes from its tool to its next step, then leaves as the last one", () => {
  const { live, tick } = hub();
  let changes = 0;
  live.subscribe(() => {
    changes += 1;
  });
  live.stepStarted(start);
  live.toolStarted("run-1", "shell");
  expect(live.entries()[0]).toMatchObject({
    phase: "tool",
    tool: { name: "shell", startedAt: 1_000 },
  });
  live.toolEnded("run-1");
  tick(2_000);
  live.stepStarted(start);
  expect(live.entries()[0]).toMatchObject({
    step: 2,
    startedAt: 1_000,
    stepStartedAt: 3_000,
    tool: null,
    blocks: [],
  });
  live.runEnded("run-1");
  expect(live.entries()).toEqual([]);
  expect(live.last()).toEqual({
    runId: "run-1",
    threadId: "thread-1",
    title: "Build nightly cassé",
    agent: "minou",
    step: 2,
    endedAt: 3_000,
  });
  expect(changes).toBe(5);
});

test("a long reasoning keeps its last characters only", () => {
  const { live } = hub();
  live.stepStarted(start);
  const long = "a".repeat(blockLimit + 10);
  live.streamed("run-1", { type: "reasoning-delta", id: "r", text: long });
  live.streamed("run-1", { type: "reasoning-delta", id: "r", text: "fin" });
  const block = live.entries()[0]?.blocks[0];
  expect(block?.kind === "think" && block.text.endsWith("fin")).toBe(true);
  expect(block?.kind === "think" && block.text.length).toBe(blockLimit + 1);
  // The count goes on past the cut, or the speed would fall to zero.
  const [entry] = live.entries();
  expect(entry && outputTokens(entry)).toBe(Math.ceil((blockLimit + 13) / 4));
});
