import { devtoolsTraceSchema } from "@felis/shared";
import { expect, test } from "vitest";
import {
  buildTrace,
  emptyComposition,
  severityOf,
  type TraceModel,
} from "./trace-model.ts";
import { untracedAgents } from "./use-trace.ts";

const start = Date.UTC(2026, 11, 17, 14, 1, 0);
const run1 = {
  id: "run1",
  agent: "minou",
  model: "deepseek-v4.1-flash",
  provider: "OpenCode Go",
  status: "done",
  traced: true,
  startedAt: start,
};
const run2 = { ...run1, id: "run2", traced: false, startedAt: start + 30000 };
const base = {
  at: start,
  durationMs: null,
  runId: "run1",
  tokens: null,
  category: null,
  content: null,
  raw: null,
};
function entry(id: string, offset: number, fields: Record<string, unknown>) {
  return { ...base, id, at: start + offset, ...fields };
}

const zero = emptyComposition();
const trace = devtoolsTraceSchema.parse({
  threadId: "thread-1",
  title: "Build nightly cassé",
  channel: "dev",
  version: "0.5.0-nightly.202612170210",
  runs: [run1, run2],
  entries: [
    entry("e0", 0, {
      tokens: 3000,
      category: "system",
      content: "Tu es Minou, agent du workspace.",
      type: "SYSTEM",
      agent: "minou",
    }),
    entry("e1", 1, {
      tokens: 9000,
      category: "tools",
      raw: { tools: 3 },
      type: "TOOLS",
      names: ["shell", "web_fetch", "read_file"],
    }),
    entry("e2", 2, {
      tokens: 2000,
      category: "context",
      content: "- Le dépôt est dans /work/felis.",
      type: "CONTEXT",
      piece: "memories",
    }),
    entry("e3", 3, {
      tokens: 1500,
      category: "context",
      content: "review-pr · release-notes",
      type: "CONTEXT",
      piece: "skills",
    }),
    entry("e4", 2000, {
      tokens: 200,
      category: "messages",
      content:
        "La nightly ne se construit plus…\nSurtout ne pousse rien sur main.",
      type: "USER",
      author: "teo",
    }),
    entry("e5", 4000, {
      durationMs: 2840,
      raw: { id: "req-1" },
      type: "REQUEST",
      index: 1,
      model: "deepseek-v4.1-flash",
      provider: "OpenCode Go",
      inputTokens: 15700,
      cachedInputTokens: 0,
      outputTokens: 312,
      reasoningTokens: 80,
      finishReason: "tool-calls",
      composition: {
        system: 3000,
        tools: 9000,
        context: 3500,
        messages: 200,
        results: 0,
        images: 0,
      },
      measured: true,
      error: null,
    }),
    entry("e6", 7000, {
      tokens: 60,
      category: "messages",
      raw: { cmd: "pnpm build" },
      type: "CALL",
      tool: "shell",
      summary: "shell(pnpm build)",
    }),
    entry("e7", 7001, {
      raw: { decision: "allow" },
      type: "AUTH",
      tool: "shell",
      verdict: "allow",
      decidedBy: "règle Développeur",
    }),
    entry("e8", 7100, {
      durationMs: 1420,
      tokens: 12000,
      category: "results",
      content: "exit 1\nCannot find module",
      type: "RESULT",
      tool: "shell",
      status: "done",
      exitCode: 1,
    }),
    entry("e9", 9000, {
      durationMs: 2110,
      raw: { id: "req-2" },
      type: "REQUEST",
      index: 2,
      model: "deepseek-v4.1-flash",
      provider: "OpenCode Go",
      inputTokens: 115760,
      cachedInputTokens: 90000,
      outputTokens: 180,
      reasoningTokens: 0,
      finishReason: "stop",
      composition: {
        system: 3000,
        tools: 9000,
        context: 3500,
        messages: 260,
        results: 100000,
        images: 0,
      },
      measured: true,
      error: null,
    }),
    entry("e10", 12000, {
      tokens: 350,
      category: "messages",
      content: "Trouvé : electron-builder 26.1 a retiré dmg-license…",
      type: "RESPONSE",
      author: "minou",
    }),
    entry("e11", 30000, {
      runId: "run2",
      tokens: 2000,
      category: "system",
      content: "Tu es Minou, second run.",
      type: "SYSTEM",
      agent: "minou",
    }),
    entry("e12", 31000, {
      runId: "run2",
      raw: { decision: "deny" },
      type: "AUTH",
      tool: "git_push",
      verdict: "deny",
      decidedBy: "règle main protégée",
    }),
    entry("e13", 31100, {
      runId: "run2",
      content: "PERMISSION_DENIED: pushing to main needs an administrator.",
      type: "ERROR",
    }),
  ],
});
const model = buildTrace(trace, 128000);
function point(index: number) {
  const found = model.points[index];
  if (found === undefined) throw new Error(`missing point ${index}`);
  return found;
}
test("the trace schema accepts the sample and builds every entry", () => {
  expect(model.entries).toBe(14);
  expect(model.requestCount).toBe(2);
  expect(model.types.join(" ")).toBe(
    "SYSTEM TOOLS CONTEXT USER REQUEST CALL AUTH RESULT RESPONSE ERROR",
  );
  expect(untracedAgents(trace.runs)).toEqual(["@minou"]);
});
test("composition accumulates, requests replace it and systems reset it", () => {
  expect(point(0).composition.system).toBe(3000);
  expect(point(1).composition.tools).toBe(9000);
  expect(point(3).composition.context).toBe(3500);
  expect(point(4).total).toBe(15700);
  const req5 = point(5).entry;
  if (req5.type !== "REQUEST") throw new Error("request expected");
  expect(point(5).composition).toEqual(req5.composition);
  expect(point(6).composition.messages).toBe(260);
  expect(point(8).composition.results).toBe(12000);
  const req9 = point(9).entry;
  if (req9.type !== "REQUEST") throw new Error("request expected");
  expect(point(9).composition).toEqual(req9.composition);
  expect(point(9).total).toBe(115760);
  expect(point(10).composition.messages).toBe(610);
  expect(point(11).composition).toEqual({
    system: 2000,
    tools: 0,
    context: 0,
    messages: 610,
    results: 0,
    images: 0,
  });
  expect(model.points.map((item) => item.total)).toEqual([
    3000, 12000, 14000, 15500, 15700, 15700, 15760, 15760, 27760, 115760,
    116110, 2610, 2610, 2610,
  ]);
});
test("alive pieces follow resets and ignore requests", () => {
  expect(point(4).alive.map((piece) => piece.index)).toEqual([0, 1, 2, 3, 4]);
  expect(point(5).alive.map((piece) => piece.index)).toEqual([0, 1, 2, 3, 4]);
  expect(point(9).alive.map((piece) => piece.index)).toEqual([
    0, 1, 2, 3, 4, 6, 8,
  ]);
  expect(point(11).alive.map((piece) => piece.index)).toEqual([4, 6, 10, 11]);
  expect(point(11).alive.map((piece) => piece.category)).toEqual([
    "messages",
    "messages",
    "messages",
    "system",
  ]);
});
test("problems flag large results, near limits, denials and errors", () => {
  expect(point(8).issues).toEqual([
    { severity: "warn", code: "largeResult", value: 12000 },
  ]);
  expect(point(9).issues).toEqual([
    { severity: "warn", code: "nearLimit", value: 115760 },
  ]);
  expect(point(12).issues).toEqual([{ severity: "error", code: "authDenied" }]);
  expect(point(13).issues).toEqual([{ severity: "error", code: "error" }]);
  expect(model.problemCount).toBe(4);
  expect(severityOf(point(8))).toBe("warn");
  expect(severityOf(point(13))).toBe("error");
  expect(severityOf(point(4))).toBeUndefined();
});
test("tool failures and failed model calls are errors too", () => {
  const extra = devtoolsTraceSchema.parse({
    threadId: "t2",
    title: "Erreurs",
    channel: null,
    version: "0.5.0-nightly.202612170210",
    runs: [run1],
    entries: [
      entry("f1", 0, {
        tokens: 100,
        category: "results",
        type: "RESULT",
        tool: "shell",
        status: "error",
        exitCode: 1,
      }),
      entry("f2", 1, {
        type: "REQUEST",
        index: 1,
        model: "m",
        provider: "p",
        inputTokens: null,
        cachedInputTokens: null,
        outputTokens: null,
        reasoningTokens: null,
        finishReason: null,
        composition: zero,
        measured: false,
        error: "timeout",
      }),
      entry("f3", 2, {
        tokens: 10,
        category: "results",
        type: "RESULT",
        tool: "shell",
        status: "denied",
        exitCode: null,
      }),
    ],
  });
  const built: TraceModel = buildTrace(extra, 128000);
  expect(built.points[0]?.issues).toEqual([
    { severity: "error", code: "toolError" },
  ]);
  expect(built.points[1]?.issues).toEqual([
    { severity: "error", code: "requestError", detail: "timeout" },
  ]);
  expect(built.points[2]?.issues).toEqual([
    { severity: "error", code: "toolError" },
  ]);
});
