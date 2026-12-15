// Shared by the goal tests: a remote model playing several agents at once.
import type { LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import type { ScriptedStep } from "../runs/testing.ts";

const usage = {
  inputTokens: {
    total: 12,
    noCache: 12,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: { total: 3, text: 3, reasoning: undefined },
};

export type Act = ScriptedStep | ((prompt: string) => ScriptedStep);
type Script = Record<string, Act[]>;

let calls = 0;

function partsOf(step: ScriptedStep): LanguageModelV4StreamPart[] {
  const tools = [step.tool, step.also].flatMap((tool) => (tool ? [tool] : []));
  return [
    ...(step.text
      ? [
          { type: "text-start" as const, id: "t" },
          { type: "text-delta" as const, id: "t", delta: step.text },
          { type: "text-end" as const, id: "t" },
        ]
      : []),
    ...tools.map((tool) => ({
      type: "tool-call" as const,
      toolCallId: `call-${++calls}`,
      toolName: tool.name,
      input: JSON.stringify(tool.input),
    })),
    {
      type: "finish",
      finishReason:
        tools.length > 0
          ? { unified: "tool-calls", raw: "tool_calls" }
          : { unified: "stop", raw: "stop" },
      usage,
    },
  ];
}

/**
 * Each agent, known by « Tu es <Name>. » in its instructions, plays its own
 * steps, the last one again once they are over. The model that checks a goal
 * gives the verdicts in order.
 */
export function castModel(verdicts: unknown[]) {
  let script: Script = {};
  let checked = 0;
  const places = new Map<string, number>();
  const prompts = new Map<string, string[]>();
  const model = new MockLanguageModelV4({
    doGenerate: async () => {
      const next = verdicts[Math.min(checked, verdicts.length - 1)];
      checked += 1;
      // What happens while the goal is being checked.
      const verdict = typeof next === "function" ? await next() : next;
      return {
        content: [{ type: "text", text: JSON.stringify(verdict) }],
        finishReason: { unified: "stop", raw: "stop" },
        usage,
        warnings: [],
      };
    },
    doStream: async ({ prompt }) => {
      const told = JSON.stringify(prompt);
      const name = Object.keys(script).find((one) =>
        told.includes(`Tu es ${one}.`),
      );
      const steps = name ? (script[name] ?? []) : [];
      const at = places.get(name ?? "") ?? 0;
      places.set(name ?? "", at + 1);
      if (name) prompts.set(name, [...(prompts.get(name) ?? []), told]);
      const act = steps[Math.min(at, steps.length - 1)] ?? { text: "Salut." };
      const step = typeof act === "function" ? act(told) : act;
      return {
        stream: simulateReadableStream({
          chunks: partsOf(step),
          initialDelayInMs: null,
          chunkDelayInMs: null,
        }),
      };
    },
  });
  return {
    model,
    play(next: Script): void {
      script = next;
      places.clear();
    },
    /** What an agent was sent at each of its calls. */
    seen: (name: string) => prompts.get(name) ?? [],
  };
}

/** A chief accepts each part as it comes back, then hands the whole back. */
export function checksParts(count: number): Act {
  const seen = new Set<string>();
  let turnOver = false;
  return (prompt) => {
    if (turnOver) {
      turnOver = false;
      return { text: "Voilà." };
    }
    const back = [...prompt.matchAll(/a rendu « [^»]+ » \(id ([0-9a-f-]+)\)/g)];
    const next = back.map((one) => one[1] ?? "").find((id) => !seen.has(id));
    if (next) {
      seen.add(next);
      const input = { goal: next, decision: "accept" };
      return { tool: { name: "review_part", input } };
    }
    turnOver = true;
    return seen.size < count
      ? { tool: { name: "wait_for_team", input: {} } }
      : { tool: { name: "finish_goal", input: { report: "Tout est prêt." } } };
  };
}

/** Answers the goal its prompt proposes. */
export function answersGoal(input: Record<string, unknown>): Act {
  return (prompt) => {
    const id = /Goal proposé \(id ([0-9a-f-]+)\)/.exec(prompt)?.[1] ?? "";
    return { tool: { name: "answer_goal", input: { goal: id, ...input } } };
  };
}
