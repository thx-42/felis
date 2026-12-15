import type {
  LanguageModelV4CallOptions,
  LanguageModelV4StreamPart,
} from "@ai-sdk/provider";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";

const usage = {
  inputTokens: {
    total: 12,
    noCache: 12,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: { total: 3, text: 3, reasoning: undefined },
};

/** A remote model standing in for the provider: streams the given chunks. */
export function scriptedModel(chunks: string[], delayMs = 0) {
  const parts: LanguageModelV4StreamPart[] = [
    { type: "text-start", id: "t" },
    ...chunks.map((delta) => ({
      type: "text-delta" as const,
      id: "t",
      delta,
    })),
    { type: "text-end", id: "t" },
    { type: "finish", finishReason: { unified: "stop", raw: "stop" }, usage },
  ];
  return new MockLanguageModelV4({
    doStream: async () => ({
      stream: simulateReadableStream({
        chunks: parts,
        initialDelayInMs: null,
        chunkDelayInMs: delayMs > 0 ? delayMs : null,
      }),
    }),
  });
}

/** Streams a first chunk, then stays silent until the call is aborted. */
export function stallingModel(first: string) {
  return new MockLanguageModelV4({
    doStream: async ({ abortSignal }) => ({
      stream: new ReadableStream<LanguageModelV4StreamPart>({
        start(controller) {
          controller.enqueue({ type: "text-start", id: "t" });
          controller.enqueue({ type: "text-delta", id: "t", delta: first });
          abortSignal?.addEventListener("abort", () =>
            controller.error(abortSignal.reason),
          );
        },
      }),
    }),
  });
}

export function failingModel(message: string) {
  return new MockLanguageModelV4({
    doStream: async () => {
      throw new Error(message);
    },
  });
}

/** A model that answers by calling one tool, the way a real one streams it. */
export function toolModel(toolName: string, input: unknown, text = "") {
  const parts: LanguageModelV4StreamPart[] = [
    ...(text
      ? [
          { type: "text-start" as const, id: "t" },
          { type: "text-delta" as const, id: "t", delta: text },
          { type: "text-end" as const, id: "t" },
        ]
      : []),
    {
      type: "tool-call",
      toolCallId: "call-1",
      toolName,
      input: JSON.stringify(input),
    },
    {
      type: "finish",
      finishReason: { unified: "tool-calls", raw: "tool_calls" },
      usage,
    },
  ];
  return new MockLanguageModelV4({
    doStream: async () => ({
      stream: simulateReadableStream({
        chunks: parts,
        initialDelayInMs: null,
        chunkDelayInMs: null,
      }),
    }),
  });
}

export type ScriptedStep = {
  text?: string;
  tool?: { name: string; input: unknown };
  /** A second call made in the same step. */
  also?: { name: string; input: unknown };
};

/**
 * A model answering each call with the next step of the script, and keeping
 * the prompts it received so tests can check what the agent was told.
 */
export function sequenceModel(
  steps: ScriptedStep[],
  /** What the hidden guard answers, when it reads (D-094). */
  guard: unknown = {
    source: "",
    why: "",
    how: "",
    verdict: "allow",
    reason: "",
  },
) {
  let index = 0;
  const prompts: string[] = [];
  /** The reasoning effort each call asked for. */
  const efforts: (string | undefined)[] = [];
  /** What the guard was given to read, one entry per check. */
  const guardPrompts: string[] = [];
  const model = new MockLanguageModelV4({
    doGenerate: async ({ prompt }) => {
      guardPrompts.push(JSON.stringify(prompt));
      return {
        content: [{ type: "text", text: JSON.stringify(guard) }],
        finishReason: { unified: "stop", raw: "stop" },
        usage,
        warnings: [],
      };
    },
    doStream: async ({ prompt, reasoning }) => {
      prompts.push(JSON.stringify(prompt));
      efforts.push(reasoning);
      const step = steps[Math.min(index, steps.length - 1)] ?? {};
      index += 1;
      const parts: LanguageModelV4StreamPart[] = [
        ...(step.text
          ? [
              { type: "text-start" as const, id: "t" },
              { type: "text-delta" as const, id: "t", delta: step.text },
              { type: "text-end" as const, id: "t" },
            ]
          : []),
        ...[step.tool, step.also].flatMap((tool, place) =>
          tool
            ? [
                {
                  type: "tool-call" as const,
                  toolCallId: `call-${index}-${place}`,
                  toolName: tool.name,
                  input: JSON.stringify(tool.input),
                },
              ]
            : [],
        ),
        {
          type: "finish",
          finishReason: step.tool
            ? { unified: "tool-calls", raw: "tool_calls" }
            : { unified: "stop", raw: "stop" },
          usage,
        },
      ];
      return {
        stream: simulateReadableStream({
          chunks: parts,
          initialDelayInMs: null,
          chunkDelayInMs: null,
        }),
      };
    },
  });
  return { model, prompts, efforts, guardPrompts };
}

/** A remote model that answers `reply` as JSON, and keeps what it was sent. */
export function jsonModel(reply: unknown) {
  const calls: LanguageModelV4CallOptions[] = [];
  const model = new MockLanguageModelV4({
    doGenerate: async (options) => {
      calls.push(options);
      return {
        content: [{ type: "text", text: JSON.stringify(reply) }],
        finishReason: { unified: "stop", raw: "stop" },
        usage: {
          inputTokens: {
            total: 1,
            noCache: 1,
            cacheRead: undefined,
            cacheWrite: undefined,
          },
          outputTokens: { total: 1, text: 1, reasoning: undefined },
        },
        warnings: [],
      };
    },
  });
  return { model, calls };
}
