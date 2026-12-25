import {
  type ContextPiece,
  oneLine,
  type ReplayPiece,
  type ReplayToolCall,
} from "@felis/shared";
import {
  type ModelMessage,
  modelMessageSchema,
  type TextPart,
  type ToolCallPart,
  type ToolResultPart,
} from "ai";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import { devtoolsBlob, devtoolsStep } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { estimate, piecesSchema } from "./trace-sizes.ts";

const recordedToolSchema = z.looseObject({
  name: z.string(),
  description: z.string().nullable().optional(),
  inputSchema: z.unknown().optional(),
});
export type RecordedTool = z.infer<typeof recordedToolSchema>;

const messageListSchema = z.array(modelMessageSchema);

export type RecordedStep = {
  id: string;
  threadId: string;
  runId: string;
  startedAt: Date;
  endedAt: Date | null;
  inputTokens: number | null;
  outputTokens: number | null;
  instructions: string;
  pieces: ContextPiece[];
  tools: RecordedTool[];
  messages: ModelMessage[];
  response: ModelMessage[];
};

function readBlobs(db: Database, hashes: string[]): Map<string, unknown> {
  const blobs = new Map<string, unknown>();
  const unique = [...new Set(hashes)];
  for (let start = 0; start < unique.length; start += 500) {
    const rows = db
      .select()
      .from(devtoolsBlob)
      .where(inArray(devtoolsBlob.hash, unique.slice(start, start + 500)))
      .all();
    for (const row of rows) {
      const value: unknown = JSON.parse(row.body);
      blobs.set(row.hash, value);
    }
  }
  return blobs;
}

function blob(blobs: Map<string, unknown>, hash: string): unknown {
  if (!blobs.has(hash)) {
    throw new AppError("NOT_FOUND", "api:errors.notFound");
  }
  return blobs.get(hash);
}

/** The recorded input of one model call, read for replay. */
export function loadRecordedStep(
  db: Database,
  threadId: string,
  stepId: string,
): RecordedStep {
  const row = db
    .select()
    .from(devtoolsStep)
    .where(
      and(eq(devtoolsStep.id, stepId), eq(devtoolsStep.threadId, threadId)),
    )
    .get();
  if (!row) throw new AppError("NOT_FOUND", "api:errors.notFound");
  const hashes = [
    row.instructionsHash,
    row.piecesHash,
    row.toolsHash,
    ...row.messageHashes,
    ...row.responseHashes,
  ];
  const blobs = readBlobs(db, hashes);
  return {
    id: row.id,
    threadId: row.threadId,
    runId: row.runId,
    startedAt: row.startedAt,
    endedAt: row.endedAt,
    inputTokens: row.inputTokens,
    outputTokens: row.outputTokens,
    instructions: z.string().parse(blob(blobs, row.instructionsHash)),
    pieces: piecesSchema.parse(blob(blobs, row.piecesHash)),
    tools: z.array(recordedToolSchema).parse(blob(blobs, row.toolsHash)),
    messages: messageListSchema.parse(
      row.messageHashes.map((hash) => blob(blobs, hash)),
    ),
    response: messageListSchema.parse(
      row.responseHashes.map((hash) => blob(blobs, hash)),
    ),
  };
}

function withoutContext(content: string): string {
  const start = content.indexOf("<felis-context>");
  const end = content.indexOf("</felis-context>");
  if (start === -1 || end === -1 || end < start) return content;
  const block = "</felis-context>";
  return `${content.slice(0, start)}${content.slice(end + block.length)}`.trim();
}

function messagePreview(message: ModelMessage): string {
  if (message.role === "system") {
    return typeof message.content === "string" ? message.content : "";
  }
  if (message.role === "user") {
    if (typeof message.content === "string") {
      return withoutContext(message.content);
    }
    return withoutContext(
      message.content
        .flatMap((part) => (part.type === "text" ? [part.text] : []))
        .join("\n"),
    );
  }
  if (message.role === "assistant") {
    if (typeof message.content === "string") return message.content;
    return message.content
      .flatMap((part) =>
        part.type === "text"
          ? [part.text]
          : part.type === "tool-call"
            ? [`${part.toolName}(${JSON.stringify(part.input)})`]
            : [],
      )
      .join("\n");
  }
  return "";
}

function plainMessage(message: ModelMessage): boolean {
  if (message.role === "system" || message.role === "user") {
    return (
      typeof message.content === "string" ||
      message.content.every((part) => part.type === "text")
    );
  }
  if (message.role === "assistant") {
    return (
      typeof message.content === "string" ||
      message.content.every((part) => part.type === "text")
    );
  }
  return false;
}

/** What a recorded request sent that replay may leave out, piece by piece. */
export function replayPieces(step: RecordedStep): ReplayPiece[] {
  const pieces: ReplayPiece[] = step.pieces.map((piece, index) => ({
    id: `context:${index}`,
    kind: "context",
    piece: piece.kind,
    tokens: estimate(piece.text),
    excerpt: oneLine(piece.text).slice(0, 80),
  }));
  const messages: ReplayPiece[] = step.messages.flatMap((message, index) =>
    plainMessage(message)
      ? [
          {
            id: `message:${index}`,
            kind: "message" as const,
            piece: null,
            tokens: estimate(JSON.stringify(message)),
            excerpt: oneLine(messagePreview(message)).slice(0, 80),
          },
        ]
      : [],
  );
  return [...pieces, ...messages];
}

export type ReplayInput = {
  instructions: string;
  pieces: ContextPiece[];
  messages: ModelMessage[];
};

function removeText(message: ModelMessage, text: string): ModelMessage {
  if (message.role !== "user" || text === "") return message;
  if (typeof message.content === "string") {
    return { ...message, content: message.content.replaceAll(text, "") };
  }
  const content = message.content.flatMap((part) => {
    if (part.type !== "text") return [];
    const next = part.text.replaceAll(text, "");
    return next === "" ? [] : [{ ...part, text: next }];
  });
  return { ...message, content };
}

function replayMessage(message: ModelMessage): ModelMessage {
  if (message.role === "system") {
    return { role: "system", content: message.content };
  }
  if (message.role === "user") {
    if (typeof message.content === "string") return message;
    const content: TextPart[] = [];
    for (const part of message.content) {
      if (part.type === "text") content.push({ type: "text", text: part.text });
    }
    return { role: "user", content };
  }
  if (message.role === "assistant") {
    if (typeof message.content === "string") return message;
    const content: Array<TextPart | ToolCallPart> = [];
    for (const part of message.content) {
      if (part.type === "text") {
        content.push({ type: "text", text: part.text });
      }
      if (part.type === "tool-call") {
        content.push({
          type: "tool-call",
          toolCallId: part.toolCallId,
          toolName: part.toolName,
          input: part.input,
        });
      }
    }
    return { role: "assistant", content };
  }
  const content: ToolResultPart[] = [];
  for (const part of message.content) {
    if (part.type === "tool-result") content.push(part);
  }
  return { role: "tool", content };
}

/** The recorded request without the chosen pieces and messages. */
export function omitInput(step: RecordedStep, omit: string[]): ReplayInput {
  const omitted = new Set(omit);
  let instructions = step.instructions;
  const removed = step.pieces.filter((_, index) =>
    omitted.has(`context:${index}`),
  );
  for (const piece of removed) {
    instructions = instructions.replaceAll(piece.text, "");
  }
  let messages = step.messages.filter(
    (_, index) => !omitted.has(`message:${index}`),
  );
  for (const piece of removed) {
    messages = messages.map((message) => removeText(message, piece.text));
  }
  if (messages.length === 0) {
    throw new AppError("INVALID_REQUEST", "api:errors.invalidForm");
  }
  return {
    instructions,
    pieces: step.pieces.filter((_, index) => !omitted.has(`context:${index}`)),
    messages: messages.map(replayMessage),
  };
}

/** What the recorded model answered: its text and tool calls. */
export function responseSummary(response: ModelMessage[]): {
  text: string;
  toolCalls: ReplayToolCall[];
} {
  let text = "";
  const toolCalls: ReplayToolCall[] = [];
  for (const message of response) {
    if (message.role !== "assistant") continue;
    if (typeof message.content === "string") {
      text += message.content;
      continue;
    }
    for (const part of message.content) {
      if (part.type === "text") text += part.text;
      if (part.type === "tool-call") {
        toolCalls.push({ toolName: part.toolName, input: part.input });
      }
    }
  }
  return { text, toolCalls };
}
