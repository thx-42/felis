import { z } from "zod";
import { messagesSchema } from "./chat.ts";
import { sessionOriginSchema } from "./session.ts";
import { toolCallSchema } from "./tool.ts";

export const runStatusSchema = z.enum([
  "running",
  /** Paused until a human allows a tool call or answers a question. */
  "waiting",
  "done",
  "error",
  "cancelled",
  "interrupted",
]);

export const runUsageSchema = z.object({
  contextTokens: z.number().nonnegative().optional(),
  inputTokens: z.number().optional(),
  outputTokens: z.number().optional(),
});

export const runSchema = z.object({
  id: z.string(),
  agentMemberId: z.string(),
  status: runStatusSchema,
  model: z.string(),
  error: z.string().nullable(),
  usage: runUsageSchema.nullable(),
  startedAt: z.iso.datetime(),
  /** Text received so far, while the run is still running. */
  text: z.string(),
  /** While running: "writing", the tool being used, or null when thinking. */
  doing: z.string().nullable().optional(),
});

export const threadStateSchema = messagesSchema.extend({
  /** The reader's own member id: their messages can be edited. */
  selfMemberId: z.string(),
  /** The message a thread was opened under, if it still exists. */
  origin: messagesSchema.shape.messages.element.nullable(),
  summarizedAt: z.iso.datetime().nullish(),
  summarizedThrough: z.string().nullish(),
  sessionOrigin: sessionOriginSchema.nullish(),
  runs: z.array(runSchema),
  toolCalls: z.array(toolCallSchema),
  /** Subscribe to the workspace events after this sequence number. */
  cursor: z.number().int().nonnegative(),
});

const runRef = { runId: z.string(), threadId: z.string() };
const ended = { ...runRef, messageId: z.string().nullable() };

function eventOf<T extends string, P extends z.ZodType>(type: T, payload: P) {
  return z.object({ seq: z.number().int(), type: z.literal(type), payload });
}

export const workspaceEventSchema = z.discriminatedUnion("type", [
  eventOf(
    "run.started",
    z.object({ ...runRef, agentMemberId: z.string(), model: z.string() }),
  ),
  eventOf("run.text", z.object({ ...runRef, delta: z.string() })),
  eventOf("run.waiting", z.object(runRef)),
  eventOf("run.activity", z.object({ ...runRef, tool: z.string().nullable() })),
  eventOf("tool.updated", z.object({ ...runRef, toolCallId: z.string() })),
  eventOf(
    "computer.updated",
    // Something changed among the workspace's computers: read them again.
    z.object({}),
  ),
  eventOf(
    "run.finished",
    z.object({ ...ended, status: z.enum(["done", "cancelled"]) }),
  ),
  eventOf(
    "run.failed",
    z.object({
      ...ended,
      status: z.enum(["error", "interrupted"]),
      error: z.string(),
    }),
  ),
  eventOf(
    "message.created",
    z.object({ messageId: z.string(), threadId: z.string() }),
  ),
  eventOf(
    "message.deleted",
    z.object({ messageId: z.string(), threadId: z.string() }),
  ),
  eventOf("goal.changed", z.object({ goalId: z.string() })),
  eventOf(
    "thread.created",
    z.object({ threadId: z.string(), channelId: z.string() }),
  ),
]);

export const runStartedSchema = z.object({ runId: z.string() });

export type RunStatus = z.infer<typeof runStatusSchema>;
export type RunUsage = z.infer<typeof runUsageSchema>;
export type Run = z.infer<typeof runSchema>;
export type ThreadState = z.infer<typeof threadStateSchema>;
export type WorkspaceEvent = z.infer<typeof workspaceEventSchema>;
