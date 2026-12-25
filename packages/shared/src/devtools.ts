import { z } from "zod";

/** What fills a model's context window, as the devtools stack it (D-276). */
export const contextCategories = [
  "system",
  "tools",
  "context",
  "messages",
  "results",
  "images",
] as const;
export const contextCategorySchema = z.enum(contextCategories);
export type ContextCategory = z.infer<typeof contextCategorySchema>;

/** The parts of the instructions that felis adds around the agent's own. */
export const contextPieceKinds = [
  "memories",
  "roster",
  "projects",
  "projectThread",
  "computer",
  "mcpUnreachable",
  "skills",
] as const;
export const contextPieceKindSchema = z.enum(contextPieceKinds);
export type ContextPieceKind = z.infer<typeof contextPieceKindSchema>;

/** A part of the instructions or of `<felis-context>`, recorded with each traced step. */
export const contextPieceSchema = z.object({
  kind: contextPieceKindSchema,
  text: z.string(),
});
export type ContextPiece = z.infer<typeof contextPieceSchema>;

export const compositionSchema = z.record(contextCategorySchema, z.number());
export type Composition = z.infer<typeof compositionSchema>;

const base = {
  id: z.string(),
  /** Epoch milliseconds. */
  at: z.number(),
  durationMs: z.number().nullable(),
  runId: z.string().nullable(),
  /** Estimated tokens this entry adds to the context; null when it adds none. */
  tokens: z.number().nullable(),
  category: contextCategorySchema.nullable(),
  /** The full text, as the model saw it. */
  content: z.string().nullable(),
  /** The stored record, for the Raw tab and the JSON export. */
  raw: z.unknown(),
};

const verdictSchema = z.enum(["allow", "ask", "deny"]);
const toolStatusSchema = z.enum([
  "pending",
  "running",
  "done",
  "error",
  "denied",
]);

export const devtoolsEntrySchema = z.discriminatedUnion("type", [
  z.object({ ...base, type: z.literal("SYSTEM"), agent: z.string() }),
  z.object({ ...base, type: z.literal("TOOLS"), names: z.array(z.string()) }),
  z.object({
    ...base,
    type: z.literal("CONTEXT"),
    piece: contextPieceKindSchema,
    /** In the system prompt, else in `<felis-context>`; absent in older traces. */
    inSystem: z.boolean().optional(),
  }),
  z.object({ ...base, type: z.literal("USER"), author: z.string() }),
  z.object({ ...base, type: z.literal("AGENT"), author: z.string() }),
  z.object({ ...base, type: z.literal("RESPONSE"), author: z.string() }),
  z.object({
    ...base,
    type: z.literal("REQUEST"),
    /** 1 for the thread's first model call. */
    index: z.number().int(),
    model: z.string(),
    provider: z.string(),
    inputTokens: z.number().nullable(),
    cachedInputTokens: z.number().nullable(),
    outputTokens: z.number().nullable(),
    reasoningTokens: z.number().nullable(),
    finishReason: z.string().nullable(),
    /** What was sent, by category, scaled to the provider's own count. */
    composition: compositionSchema,
    /** Whether the provider gave the input count (else chars / 4). */
    measured: z.boolean(),
    /** Short fingerprint of the system instructions and tool list sent. */
    prefixHash: z.string().optional(),
    /** Dollars this call cost, when its price is known and it is not a subscription. */
    costUsd: z.number().nullable().optional(),
    error: z.string().nullable(),
  }),
  z.object({ ...base, type: z.literal("THINK") }),
  z.object({
    ...base,
    type: z.literal("CALL"),
    tool: z.string(),
    summary: z.string(),
  }),
  z.object({
    ...base,
    type: z.literal("AUTH"),
    tool: z.string(),
    verdict: verdictSchema,
    decidedBy: z.string().nullable(),
  }),
  z.object({
    ...base,
    type: z.literal("RESULT"),
    tool: z.string(),
    status: toolStatusSchema,
    exitCode: z.number().nullable(),
  }),
  z.object({ ...base, type: z.literal("IMAGE"), mediaType: z.string() }),
  z.object({ ...base, type: z.literal("ERROR") }),
]);
export type DevtoolsEntry = z.infer<typeof devtoolsEntrySchema>;
export type DevtoolsEntryType = DevtoolsEntry["type"];

export const devtoolsRunSchema = z.object({
  id: z.string(),
  agent: z.string(),
  model: z.string(),
  provider: z.string(),
  status: z.string(),
  /** False for runs whose model calls were not recorded (a CLI engine). */
  traced: z.boolean(),
  startedAt: z.number(),
});
export type DevtoolsRun = z.infer<typeof devtoolsRunSchema>;

/** GET /api/devtools/threads/:threadId — a nightly's administrator only. */
export const devtoolsTraceSchema = z.object({
  threadId: z.string(),
  title: z.string(),
  channel: z.string().nullable(),
  version: z.string(),
  runs: z.array(devtoolsRunSchema),
  entries: z.array(devtoolsEntrySchema),
  /** Dollars the whole trace cost, from the requests whose price is known. */
  costUsd: z.number().nullable().optional(),
});
export type DevtoolsTrace = z.infer<typeof devtoolsTraceSchema>;

/** A context piece or a message of a recorded request that replay may leave out. */
export const replayPieceSchema = z.object({
  id: z.string(),
  kind: z.enum(["context", "message"]),
  /** The context piece kind, for a context piece. */
  piece: contextPieceKindSchema.nullable(),
  tokens: z.number(),
  excerpt: z.string(),
});
export type ReplayPiece = z.infer<typeof replayPieceSchema>;

export const devtoolsReplayOptionsSchema = z.object({
  requestId: z.string(),
  pieces: z.array(replayPieceSchema),
});
export type DevtoolsReplayOptions = z.infer<typeof devtoolsReplayOptionsSchema>;

export const replayModelSchema = z.object({
  provider: z.string().min(1),
  model: z.string().min(1),
});
export type ReplayModel = z.infer<typeof replayModelSchema>;

/** POST /api/devtools/threads/:threadId/replay — one request sent again, one step. */
export const devtoolsReplayInputSchema = z.object({
  requestId: z.string().min(1),
  model: replayModelSchema.optional(),
  omit: z.array(z.string()).default([]),
});
export type DevtoolsReplayInput = z.infer<typeof devtoolsReplayInputSchema>;

export const replayToolCallSchema = z.object({
  toolName: z.string(),
  input: z.unknown(),
});
export type ReplayToolCall = z.infer<typeof replayToolCallSchema>;

export const replaySideSchema = z.object({
  tokens: z.number(),
  durationMs: z.number().nullable(),
  text: z.string(),
  toolCalls: z.array(replayToolCallSchema),
});
export type ReplaySide = z.infer<typeof replaySideSchema>;

export const devtoolsReplayResultSchema = z.object({
  requestId: z.string(),
  provider: z.string(),
  model: z.string(),
  before: replaySideSchema,
  after: replaySideSchema,
  /** Whether both sides made the same tool call; null when neither made one. */
  sameToolCall: z.boolean().nullable(),
});
export type DevtoolsReplayResult = z.infer<typeof devtoolsReplayResultSchema>;
