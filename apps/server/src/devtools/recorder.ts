import { createHash } from "node:crypto";
import type { ContextPiece } from "@felis/shared";
import { asSchema, type ModelMessage, type ToolSet } from "ai";
import { eq } from "drizzle-orm";
import type { Logger } from "pino";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { devtoolsBlob, devtoolsStep } from "../db/schema.ts";

export type SentStep = {
  instructions: string;
  messages: ModelMessage[];
  tools: ToolSet;
  pieces: ContextPiece[];
};

export type StepEnd = {
  inputTokens: number | undefined;
  cachedInputTokens: number | undefined;
  outputTokens: number | undefined;
  reasoningTokens: number | undefined;
  finishReason: string | undefined;
  response: ModelMessage[];
};

/** What a step tells the devtools while it streams. */
export type StepTrace = {
  firstToken(): void;
  reasoning(delta: string): void;
  finish(end: StepEnd): void;
  fail(error: unknown): void;
};

function inlineByteSize(value: string): string {
  const comma = value.startsWith("data:") ? value.indexOf(",") : -1;
  const payload = comma === -1 ? value : value.slice(comma + 1);
  return `[${Math.floor((payload.length * 3) / 4)} bytes]`;
}

function isInlineBinary(
  record: Record<string, unknown>,
  key: string,
  inner: unknown,
): inner is string {
  if (typeof inner !== "string") return false;
  if (/^https?:\/\//i.test(inner)) return false;
  const kind = record.type;
  if ((kind === "file" || kind === "media") && key === "data") return true;
  return kind === "image" && key === "image";
}

/** Pictures are kept as their size: the devtools show where they went, not them. */
export function withoutBytes(value: unknown): unknown {
  if (value instanceof Uint8Array) return `[${value.byteLength} bytes]`;
  if (value instanceof ArrayBuffer) return `[${value.byteLength} bytes]`;
  if (value instanceof URL) return value.href;
  if (Array.isArray(value)) return value.map(withoutBytes);
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return Object.fromEntries(
      Object.entries(record).map(([key, inner]) => [
        key,
        isInlineBinary(record, key, inner)
          ? inlineByteSize(inner)
          : withoutBytes(inner),
      ]),
    );
  }
  return value;
}

function store(db: Database, value: unknown): string {
  const body = JSON.stringify(withoutBytes(value));
  const hash = createHash("sha256").update(body).digest("hex");
  db.insert(devtoolsBlob).values({ hash, body }).onConflictDoNothing().run();
  return hash;
}

async function toolList(tools: ToolSet) {
  return Promise.all(
    Object.entries(tools).map(async ([name, tool]) => ({
      name,
      description: tool.description ?? null,
      inputSchema: await asSchema(tool.inputSchema).jsonSchema,
    })),
  );
}

/**
 * Records every model call of an API-key run, for the devtools of a nightly
 * (D-276). A recording that fails is logged and never stops the run.
 */
export function createDevtoolsRecorder(db: Database, logger: Logger) {
  const guard = (what: string, action: () => void) => {
    try {
      action();
    } catch (error) {
      logger.warn({ err: error }, `devtools: could not record ${what}`);
    }
  };
  async function begin(
    job: { runId: string; threadId: string },
    sent: SentStep,
  ): Promise<StepTrace> {
    const id = newId();
    const tools = await toolList(sent.tools).catch((error: unknown) => {
      logger.warn({ err: error }, "devtools: could not describe the tools");
      return [];
    });
    guard("a step", () =>
      db
        .insert(devtoolsStep)
        .values({
          id,
          runId: job.runId,
          threadId: job.threadId,
          startedAt: new Date(),
          instructionsHash: store(db, sent.instructions),
          piecesHash: store(db, sent.pieces),
          toolsHash: store(db, tools),
          messageHashes: sent.messages.map((message) => store(db, message)),
        })
        .run(),
    );
    let reasoning = "";
    let first: Date | undefined;
    const update = (
      what: string,
      set: () => Partial<typeof devtoolsStep.$inferInsert>,
    ) =>
      guard(what, () =>
        db.update(devtoolsStep).set(set()).where(eq(devtoolsStep.id, id)).run(),
      );
    return {
      firstToken: () => {
        first ??= new Date();
      },
      reasoning: (delta) => {
        reasoning += delta;
      },
      finish: (end) =>
        update("the end of a step", () => ({
          firstTokenAt: first ?? null,
          endedAt: new Date(),
          reasoning: reasoning || null,
          inputTokens: end.inputTokens ?? null,
          cachedInputTokens: end.cachedInputTokens ?? null,
          outputTokens: end.outputTokens ?? null,
          reasoningTokens: end.reasoningTokens ?? null,
          finishReason: end.finishReason ?? null,
          responseHashes: end.response.map((message) => store(db, message)),
        })),
      fail: (error) =>
        update("a failed step", () => ({
          firstTokenAt: first ?? null,
          endedAt: new Date(),
          reasoning: reasoning || null,
          error: error instanceof Error ? error.message : String(error),
        })),
    };
  }
  return { begin };
}

export type DevtoolsRecorder = ReturnType<typeof createDevtoolsRecorder>;
