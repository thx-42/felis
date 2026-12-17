import type { DevtoolsEntry } from "@felis/shared";
import { z } from "zod";
import type { Loaded, StepRow } from "./trace-load.ts";
import {
  composition,
  estimate,
  imageTokens,
  messageImages,
  piecesSchema,
  piecesTokens,
  type SentMessage,
  sentMessageSchema,
} from "./trace-sizes.ts";

type RunInfo = { id: string; agent: string; model: string; provider: string };

const toolListSchema = z.array(
  z.looseObject({ name: z.string(), description: z.string().nullable() }),
);

const ms = (date: Date | null) => date?.getTime() ?? null;

type HashedMessage = { hash: string; message: SentMessage };

function sent(blobs: Loaded["blobs"], step: StepRow) {
  const hashedMessages: HashedMessage[] = step.messageHashes.flatMap((hash) => {
    const parsed = sentMessageSchema.safeParse(blobs.get(hash));
    return parsed.success ? [{ hash, message: parsed.data }] : [];
  });
  return {
    instructions: z.string().catch("").parse(blobs.get(step.instructionsHash)),
    pieces: piecesSchema.catch([]).parse(blobs.get(step.piecesHash)),
    tools: toolListSchema.catch([]).parse(blobs.get(step.toolsHash)),
    hashedMessages,
    messages: hashedMessages.map((entry) => entry.message),
    response: step.responseHashes.map((hash) => blobs.get(hash)),
  };
}
type Sent = ReturnType<typeof sent>;

const none = { durationMs: null, raw: null };

/** What every step of the run sends again: shown once, at its first step. */
function runStart(step: StepRow, run: RunInfo, input: Sent): DevtoolsEntry[] {
  const at = step.startedAt.getTime();
  const base = { ...none, runId: run.id };
  const system = Math.max(
    0,
    estimate(input.instructions) - piecesTokens(input.pieces),
  );
  return [
    {
      ...base,
      id: `${step.id}:system`,
      type: "SYSTEM",
      at: at - 3,
      agent: run.agent,
      tokens: system,
      category: "system",
      content: input.instructions,
    },
    {
      ...base,
      id: `${step.id}:tools`,
      type: "TOOLS",
      at: at - 2,
      names: input.tools.map((tool) => tool.name),
      tokens: estimate(JSON.stringify(input.tools)),
      category: "tools",
      content: input.tools
        .map((tool) => `${tool.name}: ${tool.description ?? ""}`)
        .join("\n"),
      raw: input.tools,
    },
    ...input.pieces.map(
      (piece, index): DevtoolsEntry => ({
        ...base,
        id: `${step.id}:piece:${index}`,
        type: "CONTEXT",
        at: at - 1,
        piece: piece.kind,
        tokens: estimate(piece.text),
        category: "context",
        content: piece.text,
      }),
    ),
  ];
}

/** Pictures sent for the first time in this run. */
function newImages(
  step: StepRow,
  run: RunInfo,
  seen: Set<string>,
  messages: HashedMessage[],
) {
  const entries: DevtoolsEntry[] = [];
  messages.forEach(({ hash, message }, index) => {
    if (seen.has(hash)) return;
    seen.add(hash);
    messageImages(message).forEach((mediaType, n) => {
      entries.push({
        ...none,
        id: `${step.id}:image:${index}:${n}`,
        type: "IMAGE",
        at: step.startedAt.getTime() - 1,
        runId: run.id,
        mediaType,
        tokens: imageTokens,
        category: "images",
        content: null,
      });
    });
  });
  return entries;
}

function responseText(response: unknown[]): string {
  return response
    .flatMap((message) => {
      const parsed = sentMessageSchema.safeParse(message);
      if (!parsed.success) return [];
      const { content } = parsed.data;
      if (typeof content === "string") return [content];
      return content.flatMap((part) =>
        part.type === "text" ? [String(part.text ?? "")] : [],
      );
    })
    .join("\n")
    .trim();
}

function request(
  step: StepRow,
  run: RunInfo,
  index: number,
  input: Sent,
): DevtoolsEntry {
  const { startedAt, endedAt } = step;
  const shape = composition({ ...input, inputTokens: step.inputTokens });
  return {
    id: step.id,
    type: "REQUEST",
    at: startedAt.getTime(),
    durationMs: endedAt ? endedAt.getTime() - startedAt.getTime() : null,
    runId: run.id,
    tokens: null,
    category: null,
    content: responseText(input.response) || null,
    raw: {
      sentMessages: step.messageHashes.length,
      firstTokenAt: ms(step.firstTokenAt),
      response: input.response,
    },
    index,
    model: run.model,
    provider: run.provider,
    inputTokens: step.inputTokens,
    cachedInputTokens: step.cachedInputTokens,
    outputTokens: step.outputTokens,
    reasoningTokens: step.reasoningTokens,
    finishReason: step.finishReason,
    ...shape,
    error: step.error,
  };
}

function thinking(step: StepRow, run: RunInfo): DevtoolsEntry[] {
  if (!step.reasoning) return [];
  const at = (step.firstTokenAt ?? step.startedAt).getTime() + 1;
  return [
    {
      ...none,
      id: `${step.id}:think`,
      type: "THINK",
      at,
      runId: run.id,
      tokens: step.reasoningTokens ?? estimate(step.reasoning),
      category: null,
      content: step.reasoning,
    },
  ];
}

/** The entries of every recorded model call, numbered across the thread. */
export function stepEntries(
  loaded: Loaded,
  runs: Map<string, RunInfo>,
): DevtoolsEntry[] {
  const started = new Set<string>();
  const seen = new Map<string, Set<string>>();
  return loaded.steps.flatMap((step, index) => {
    const run = runs.get(step.runId);
    if (!run) return [];
    const input = sent(loaded.blobs, step);
    const first = !started.has(run.id);
    started.add(run.id);
    const images = seen.get(run.id) ?? new Set<string>();
    seen.set(run.id, images);
    return [
      ...(first ? runStart(step, run, input) : []),
      ...newImages(step, run, images, input.hashedMessages),
      request(step, run, index + 1, input),
      ...thinking(step, run),
    ];
  });
}

export type { RunInfo };
