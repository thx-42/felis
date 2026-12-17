import type { ModelMessage, TextStreamPart, ToolSet } from "ai";
import type { StepTrace } from "./recorder.ts";

type Part = TextStreamPart<ToolSet>;

/** Follows a step's stream for the devtools: first token, reasoning, usage. */
export function observeStep(trace: StepTrace | undefined) {
  const end = {
    inputTokens: undefined as number | undefined,
    cachedInputTokens: undefined as number | undefined,
    outputTokens: undefined as number | undefined,
    reasoningTokens: undefined as number | undefined,
    finishReason: undefined as string | undefined,
  };
  return {
    seen(part: Part): void {
      if (!trace) return;
      trace.streamed(part);
      if (part.type === "text-delta" || part.type === "tool-input-start") {
        trace.firstToken();
      }
      if (part.type === "reasoning-delta") {
        trace.firstToken();
        trace.reasoning(part.text);
      }
      if (part.type === "finish") {
        const usage = part.totalUsage;
        end.inputTokens = usage.inputTokens;
        end.outputTokens = usage.outputTokens;
        end.cachedInputTokens = usage.inputTokenDetails?.cacheReadTokens;
        end.reasoningTokens = usage.outputTokenDetails?.reasoningTokens;
        end.finishReason = part.finishReason;
      }
    },
    finish(response: ModelMessage[]): void {
      trace?.finish({ ...end, response });
    },
    fail(error: unknown): void {
      trace?.fail(error);
    },
  };
}
