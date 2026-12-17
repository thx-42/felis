import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
// Only read inside references(): the cycle with schema.ts is harmless.
import { run } from "./schema.ts";

/**
 * What a nightly sends its models, stored once whatever the number of steps
 * that send it again (D-276): a message, the instructions, the tool list.
 */
export const devtoolsBlob = sqliteTable("devtools_blob", {
  /** sha256 of `body`. */
  hash: text("hash").primaryKey(),
  /** JSON text. */
  body: text("body").notNull(),
});

/** One model call of a run, as the devtools show it (nightly only, D-276). */
export const devtoolsStep = sqliteTable(
  "devtools_step",
  {
    id: text("id").primaryKey(),
    runId: text("run_id")
      .notNull()
      .references(() => run.id, { onDelete: "cascade" }),
    threadId: text("thread_id").notNull(),
    startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
    firstTokenAt: integer("first_token_at", { mode: "timestamp_ms" }),
    endedAt: integer("ended_at", { mode: "timestamp_ms" }),
    instructionsHash: text("instructions_hash").notNull(),
    piecesHash: text("pieces_hash").notNull(),
    toolsHash: text("tools_hash").notNull(),
    /** The messages sent, in order. */
    messageHashes: text("message_hashes", { mode: "json" })
      .$type<string[]>()
      .notNull(),
    /** What the model answered: text and tool calls. */
    responseHashes: text("response_hashes", { mode: "json" })
      .$type<string[]>()
      .notNull()
      .default([]),
    reasoning: text("reasoning"),
    inputTokens: integer("input_tokens"),
    cachedInputTokens: integer("cached_input_tokens"),
    outputTokens: integer("output_tokens"),
    reasoningTokens: integer("reasoning_tokens"),
    finishReason: text("finish_reason"),
    error: text("error"),
  },
  (t) => [index("devtools_step_thread_index").on(t.threadId, t.startedAt)],
);
