import { createHash } from "node:crypto";
import type { ContextPiece } from "@felis/shared";
import {
  asSchema,
  type ModelMessage,
  type TextStreamPart,
  type ToolSet,
} from "ai";
import { eq } from "drizzle-orm";
import type { Logger } from "pino";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { devtoolsBlob, devtoolsStep } from "../db/schema.ts";
import type { LiveHub } from "./live.ts";
import { liveStart } from "./live-start.ts";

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
  /** Every part of the stream, for the live tab. */
  streamed(part: TextStreamPart<ToolSet>): void;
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

function insertStep(
  db: Database,
  step: { id: string; runId: string; threadId: string },
  sent: SentStep,
  tools: unknown,
): void {
  db.insert(devtoolsStep)
    .values({
      id: step.id,
      runId: step.runId,
      threadId: step.threadId,
      startedAt: new Date(),
      instructionsHash: store(db, sent.instructions),
      piecesHash: store(db, sent.pieces),
      toolsHash: store(db, tools),
      messageHashes: sent.messages.map((message) => store(db, message)),
    })
    .run();
}

/**
 * Records every model call of an API-key run, for the devtools of a nightly
 * (D-276). A recording that fails is logged and never stops the run.
 */
export function createDevtoolsRecorder(
  db: Database,
  logger: Logger,
  live?: LiveHub,
) {
  const guard = (what: string, action: () => void) => {
    try {
      action();
    } catch (error) {
      logger.warn({ err: error }, `devtools: could not record ${what}`);
    }
  };
  async function begin(
    job: { runId: string; threadId: string; agentMemberId: string },
    sent: SentStep,
  ): Promise<StepTrace> {
    const id = newId();
    const tools = await toolList(sent.tools).catch((error: unknown) => {
      logger.warn({ err: error }, "devtools: could not describe the tools");
      return [];
    });
    guard("the live step", () =>
      live?.stepStarted(liveStart(db, job, sent, tools)),
    );
    guard("a step", () => insertStep(db, { id, ...job }, sent, tools));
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
      streamed: (part) =>
        guard("a live part", () => live?.streamed(job.runId, part)),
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
  return {
    begin,
    /** Between two model calls, the tool the run executes. */
    toolStarted: (runId: string, name: string) =>
      guard("a live tool", () => live?.toolStarted(runId, name)),
    toolEnded: (runId: string) =>
      guard("a live tool", () => live?.toolEnded(runId)),
    runEnded: (runId: string) =>
      guard("a live run", () => live?.runEnded(runId)),
  };
}

export type DevtoolsRecorder = ReturnType<typeof createDevtoolsRecorder>;
