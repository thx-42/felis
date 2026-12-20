import type { AgentAppearance, FixedEffort, RunUsage } from "@felis/shared";
import {
  type ModelMessage,
  streamText,
  type TextStreamPart,
  type ToolSet,
} from "ai";
import { AppError } from "../errors.ts";
import type { createTextWriter, prepare, Step } from "./execute.ts";
import type { ModelTimeout } from "./model.ts";
import { correctableCards } from "./step-results.ts";
import { cardFromCall, runsInLoop } from "./tools.ts";

type Agent = { memberId: string; appearance: AgentAppearance };
type Prepared = Awaited<ReturnType<typeof prepare>>;

export function callModel(
  timeout: ModelTimeout,
  model: Prepared["model"],
  prompt: { instructions: string; messages: ModelMessage[] },
  tools: ToolSet,
  signal: AbortSignal,
  reasoning: FixedEffort | undefined,
) {
  return streamText({
    model,
    ...prompt,
    tools,
    abortSignal: signal,
    timeout,
    ...(reasoning === undefined ? {} : { reasoning }),
    // Errors also come through the stream, where they are rethrown.
    onError: () => undefined,
  });
}

/** Reads the stream: text goes to the journal, tool calls are sorted. */
export async function collect(
  stream: ReturnType<typeof callModel>["stream"],
  writer: ReturnType<typeof createTextWriter>,
  agent: Agent,
  using: (tool: string) => void,
  seen: (part: TextStreamPart<ToolSet>) => void,
): Promise<Omit<Step, "messages">> {
  const step: Omit<Step, "messages"> = {
    usage: undefined,
    card: undefined,
    calls: [],
  };
  let refused = false;
  let wrote = false;
  for await (const part of stream) {
    seen(part);
    if (part.type === "text-delta") {
      writer.push(part.text);
      wrote ||= part.text.trim() !== "";
    }
    if (part.type === "error") throw part.error;
    // A tool shows as soon as the model starts writing its input.
    if (part.type === "tool-input-start" || part.type === "tool-call") {
      writer.flush();
      using(part.toolName);
    }
    if (part.type === "tool-call" && runsInLoop(part.toolName)) {
      step.calls.push(part);
    } else if (part.type === "tool-call") {
      const card = cardFromCall(part, agent);
      step.card ??= card;
      // A rejected interface or proposal goes back to the model, with what
      // is wrong, so it can fix it on the next step.
      if (!card && correctableCards.has(part.toolName)) step.calls.push(part);
      else refused ||= card === undefined;
    }
    if (part.type === "finish") {
      const { inputTokens, outputTokens } = part.totalUsage;
      step.usage = {
        ...(inputTokens !== undefined && { inputTokens }),
        ...(outputTokens !== undefined && { outputTokens }),
      };
    }
  }
  if (refused && !step.card && !wrote && step.calls.length === 0) {
    throw new AppError("MODEL_BAD_TOOL_CALL", "runs:errors.badToolCall");
  }
  return step;
}

export function addUsage(
  total: RunUsage | undefined,
  more: RunUsage | undefined,
): RunUsage | undefined {
  if (!more) return total;
  const sum = (a?: number, b?: number) =>
    a === undefined && b === undefined ? undefined : (a ?? 0) + (b ?? 0);
  const input = sum(total?.inputTokens, more.inputTokens);
  const output = sum(total?.outputTokens, more.outputTokens);
  return {
    ...(more.inputTokens !== undefined && {
      contextTokens: more.inputTokens + (more.outputTokens ?? 0),
    }),
    ...(input !== undefined && { inputTokens: input }),
    ...(output !== undefined && { outputTokens: output }),
  };
}
