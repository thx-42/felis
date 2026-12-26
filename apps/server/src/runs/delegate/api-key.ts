import { apiKeyPresetSchema } from "@felis/shared";
import {
  type ModelMessage,
  streamText,
  type ToolResultPart,
  type ToolSet,
} from "ai";
import { AppError } from "../../errors.ts";
import { apiKeyRefOf, conversationHeaders } from "../../providers/presets.ts";
import { recordProviderUsage } from "../../providers/token-cap.ts";
import { modelTimeout } from "../model.ts";
import { computerSpecs } from "../tools.ts";
import type { SubAgent } from "./types.ts";

const maxSteps = 50;

function modelOf({ deps, job, source, delegate }: SubAgent) {
  const preset = apiKeyPresetSchema.parse(source.preset);
  return deps.modelFactory({
    providerName: source.name,
    baseUrl: source.baseUrl,
    apiKey: deps.vault.resolve(source.workspaceId, apiKeyRefOf(source)),
    modelId: delegate.model,
    preset,
    headers: conversationHeaders(preset, job.threadId),
  });
}

async function step(sub: SubAgent, messages: ModelMessage[]) {
  const result = streamText({
    model: modelOf(sub),
    instructions: sub.instructions,
    messages,
    tools: computerSpecs(sub.locale) as ToolSet,
    abortSignal: sub.signal,
    timeout: modelTimeout,
    // Errors also come through the stream, where they are rethrown.
    onError: () => undefined,
  });
  let text = "";
  const calls: { toolCallId: string; toolName: string; input: unknown }[] = [];
  for await (const part of result.stream) {
    if (part.type === "text-delta") text += part.text;
    else if (part.type === "tool-call") calls.push(part);
    else if (part.type === "error") throw part.error;
  }
  sub.signal.throwIfAborted();
  // Each step counts in the provider's cap, even if a later one fails.
  recordProviderUsage(
    sub.deps.db,
    { id: sub.named.id, model: sub.delegate.model },
    await result.totalUsage,
  );
  return { text, calls, messages: (await result.response).messages };
}

/** A sub-agent on an API key: our loop, until it answers without acting. */
export async function runApiKeySubAgent(sub: SubAgent): Promise<string> {
  let messages: ModelMessage[] = [{ role: "user", content: sub.task }];
  for (let index = 0; index < maxSteps; index += 1) {
    const done = await step(sub, messages);
    if (done.calls.length === 0) return done.text;
    const content: ToolResultPart[] = [];
    for (const call of done.calls) {
      const { text } = await sub.act({ ...call, callId: call.toolCallId });
      content.push({
        type: "tool-result",
        toolCallId: call.toolCallId,
        toolName: call.toolName,
        output: { type: "text", value: text },
      });
    }
    // The SDK answers a malformed call itself: ours already answers each one.
    const said = done.messages.filter(
      (message) => message.role === "assistant",
    );
    messages = [...messages, ...said, { role: "tool", content }];
  }
  throw new AppError("RUN_TOO_LONG", "runs:errors.tooLong", {
    params: { maxSteps },
  });
}
