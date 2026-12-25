import {
  apiKeyPresetSchema,
  type DevtoolsReplayInput,
  type DevtoolsReplayResult,
  type ReplayToolCall,
  type RunUsage,
} from "@felis/shared";
import { stepCountIs, streamText, type ToolSet } from "ai";
import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { provider, run } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { accountFor } from "../providers/account.ts";
import { apiKeyRefOf, conversationHeaders } from "../providers/presets.ts";
import type { Pricing } from "../providers/pricing.ts";
import { recordProviderUsage } from "../providers/token-cap.ts";
import { type ModelFactory, modelTimeout } from "../runs/model.ts";
import type { createVault } from "../vault/vault.ts";
import {
  checkLimits,
  chosenProvider,
  type ProviderRow,
  replayTools,
  sameCalls,
} from "./replay-provider.ts";
import {
  loadRecordedStep,
  omitInput,
  type RecordedStep,
  type RecordedTool,
  responseSummary,
} from "./replay-step.ts";
import { estimate } from "./trace-sizes.ts";

export type ReplayDeps = {
  db: Database;
  vault: ReturnType<typeof createVault>;
  modelFactory: ModelFactory;
  pricing?: Pricing | undefined;
};

type Prepared = {
  step: RecordedStep;
  named: ProviderRow;
  modelId: string;
  model: ReturnType<ModelFactory>;
  sent: ReturnType<typeof omitInput>;
  tools: ToolSet;
  before: ReturnType<typeof responseSummary>;
};

function prepareReplay(
  deps: ReplayDeps,
  input: {
    threadId: string;
    workspaceId: string;
    userId: string;
    body: DevtoolsReplayInput;
  },
): Prepared {
  const { db } = deps;
  const step = loadRecordedStep(db, input.threadId, input.body.requestId);
  const originalRun = db.select().from(run).where(eq(run.id, step.runId)).get();
  if (!originalRun) {
    throw new AppError("NOT_FOUND", "runs:errors.runNotFound");
  }
  const originalProvider = db
    .select()
    .from(provider)
    .where(eq(provider.id, originalRun.providerId))
    .get();
  const { named, model: modelId } = chosenProvider(
    db,
    input.workspaceId,
    input.body,
    {
      provider: originalProvider,
      model: originalRun.model,
    },
  );
  checkLimits(
    deps,
    {
      threadId: input.threadId,
      workspaceId: input.workspaceId,
      agentMemberId: originalRun.agentMemberId,
    },
    named,
  );
  const source = accountFor(db, named, input.userId);
  const preset = apiKeyPresetSchema.parse(source.preset);
  const model = deps.modelFactory({
    providerName: source.name,
    baseUrl: source.baseUrl,
    apiKey: deps.vault.resolve(source.workspaceId, apiKeyRefOf(source)),
    modelId,
    preset,
    headers: conversationHeaders(preset, input.threadId),
  });
  return {
    step,
    named,
    modelId,
    model,
    sent: omitInput(step, input.body.omit),
    tools: replayTools(step.tools),
    before: responseSummary(step.response),
  };
}

type Called = {
  text: string;
  toolCalls: ReplayToolCall[];
  usage: RunUsage | undefined;
  durationMs: number;
};

async function callReplay(input: {
  model: ReturnType<ModelFactory>;
  sent: ReturnType<typeof omitInput>;
  tools: ToolSet;
  signal?: AbortSignal | undefined;
}): Promise<Called> {
  const started = Date.now();
  let text = "";
  const toolCalls: ReplayToolCall[] = [];
  let usage: RunUsage | undefined;
  try {
    const result = streamText({
      model: input.model,
      instructions: input.sent.instructions,
      messages: input.sent.messages,
      tools: input.tools,
      stopWhen: stepCountIs(1),
      timeout: modelTimeout,
      ...(input.signal === undefined ? {} : { abortSignal: input.signal }),
      // Errors also come through the stream, where they are rethrown.
      onError: () => undefined,
    });
    for await (const part of result.stream) {
      if (part.type === "text-delta") text += part.text;
      if (part.type === "tool-call") {
        toolCalls.push({ toolName: part.toolName, input: part.input });
      }
      if (part.type === "finish") {
        const totals = part.totalUsage;
        usage = {
          ...(totals.inputTokens === undefined
            ? {}
            : { inputTokens: totals.inputTokens }),
          ...(totals.outputTokens === undefined
            ? {}
            : { outputTokens: totals.outputTokens }),
        };
      }
      if (part.type === "error") throw part.error;
    }
  } catch (error) {
    throw new AppError("MODEL_FAILED", "runs:errors.modelFailed", {
      params: {
        detail: error instanceof Error ? error.message : String(error),
      },
      cause: error,
    });
  }
  return {
    text,
    toolCalls,
    usage,
    durationMs: Math.max(0, Date.now() - started),
  };
}

/** Sends one recorded request again with one model step; no tool is executed. */
export async function replayStep(
  deps: ReplayDeps,
  input: {
    threadId: string;
    workspaceId: string;
    userId: string;
    body: DevtoolsReplayInput;
    signal?: AbortSignal | undefined;
  },
): Promise<DevtoolsReplayResult> {
  const prepared = prepareReplay(deps, input);
  const called = await callReplay({
    model: prepared.model,
    sent: prepared.sent,
    tools: prepared.tools,
    signal: input.signal,
  });
  recordProviderUsage(
    deps.db,
    { id: prepared.named.id, model: prepared.modelId },
    called.usage,
  );
  const { step, before } = prepared;
  return {
    requestId: step.id,
    provider: prepared.named.name,
    model: prepared.modelId,
    before: {
      tokens: step.inputTokens ?? estimateRecorded(step),
      durationMs: step.endedAt
        ? Math.max(0, step.endedAt.getTime() - step.startedAt.getTime())
        : null,
      text: before.text,
      toolCalls: before.toolCalls,
    },
    after: {
      tokens:
        called.usage?.inputTokens ??
        estimateInput({
          instructions: prepared.sent.instructions,
          tools: step.tools,
          messages: prepared.sent.messages,
        }),
      durationMs: called.durationMs,
      text: called.text.trim(),
      toolCalls: called.toolCalls,
    },
    sameToolCall: sameCalls(before.toolCalls, called.toolCalls),
  };
}

function estimateInput(input: {
  instructions: string;
  tools: RecordedTool[];
  messages: RecordedStep["messages"];
}): number {
  return (
    estimate(input.instructions) +
    estimate(JSON.stringify(input.tools)) +
    estimate(JSON.stringify(input.messages))
  );
}

function estimateRecorded(step: RecordedStep): number {
  return estimateInput({
    instructions: step.instructions,
    tools: step.tools,
    messages: step.messages,
  });
}
