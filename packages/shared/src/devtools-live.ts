import { z } from "zod";
import { compositionSchema } from "./devtools.ts";

/** What an agent is doing right now, as the live devtools tab shows it. */
export const livePhases = [
  "waiting",
  "thinking",
  "writing",
  "calling",
  "tool",
] as const;
export const livePhaseSchema = z.enum(livePhases);
export type LivePhase = z.infer<typeof livePhaseSchema>;

/** One piece of the step being streamed, in the order the model sent it. */
export const liveBlockSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("think"), text: z.string() }),
  z.object({ kind: z.literal("text"), text: z.string() }),
  z.object({
    kind: z.literal("call"),
    tool: z.string(),
    /** The input as the model writes it: JSON, possibly unfinished. */
    input: z.string(),
    done: z.boolean(),
  }),
]);
export type LiveBlock = z.infer<typeof liveBlockSchema>;

export const liveRunSchema = z.object({
  runId: z.string(),
  threadId: z.string(),
  title: z.string(),
  /** The channel's name; null in a direct message. */
  channel: z.string().nullable(),
  agent: z.string(),
  model: z.string(),
  /** Epoch milliseconds. */
  startedAt: z.number(),
  /** 1 for the run's first model call. */
  step: z.number().int(),
  stepStartedAt: z.number(),
  firstTokenAt: z.number().nullable(),
  phase: livePhaseSchema,
  /** The tool running between two model calls. */
  tool: z.object({ name: z.string(), startedAt: z.number() }).nullable(),
  blocks: z.array(liveBlockSchema),
  /** Estimated tokens received in this step (chars / 4). */
  outputTokens: z.number(),
  /** What this step sent, by category, estimated (D-276). */
  composition: compositionSchema,
  /** Whether the reader may stop it (they write in its thread). */
  canStop: z.boolean(),
});
export type LiveRun = z.infer<typeof liveRunSchema>;

/** Each event of GET /api/devtools/live: every run the reader may see. */
export const devtoolsLiveSchema = z.object({
  at: z.number(),
  runs: z.array(liveRunSchema),
  /** The last run that ended since the server started, if the reader may see it. */
  last: z
    .object({
      runId: z.string(),
      threadId: z.string(),
      title: z.string(),
      agent: z.string(),
      step: z.number().int(),
      endedAt: z.number(),
    })
    .nullable(),
});
export type DevtoolsLive = z.infer<typeof devtoolsLiveSchema>;
