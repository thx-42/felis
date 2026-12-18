import {
  type Composition,
  type ContextCategory,
  type ContextPiece,
  contextCategories,
  contextPieceSchema,
} from "@felis/shared";
import { z } from "zod";

/** Tokens a text likely takes: the devtools only estimate (D-276). */
export const estimateChars = (chars: number): number => Math.ceil(chars / 4);
export const estimate = (text: string): number => estimateChars(text.length);

/** What one picture usually costs a model. */
export const imageTokens = 1600;

const partSchema = z.looseObject({ type: z.string() });
export const sentMessageSchema = z.looseObject({
  role: z.string(),
  content: z.union([z.string(), z.array(partSchema)]),
});
export type SentMessage = z.infer<typeof sentMessageSchema>;
type Part = z.infer<typeof partSchema>;

export const piecesSchema = z.array(contextPieceSchema);

export function emptyComposition(): Composition {
  return Object.fromEntries(
    contextCategories.map((key) => [key, 0]),
  ) as Composition;
}

const json = (value: unknown) => JSON.stringify(value ?? null);

function partCategory(part: Part): [ContextCategory, number] | undefined {
  if (part.type === "text")
    return ["messages", estimate(String(part.text ?? ""))];
  if (part.type === "tool-call")
    return ["messages", estimate(json(part.input))];
  if (part.type === "tool-result")
    return ["results", estimate(json(part.output))];
  if (part.type === "file" || part.type === "image") {
    return ["images", imageTokens];
  }
  return undefined;
}

/** A sent message's weight, by category. */
export function messageSizes(message: SentMessage): Composition {
  const sizes = emptyComposition();
  if (typeof message.content === "string") {
    sizes.messages += estimate(message.content);
    return sizes;
  }
  for (const part of message.content) {
    const found = partCategory(part);
    if (found) sizes[found[0]] += found[1];
  }
  return sizes;
}

/** The pictures a message carries, with their type. */
export function messageImages(message: SentMessage): string[] {
  if (typeof message.content === "string") return [];
  return message.content
    .filter((part) => part.type === "file" || part.type === "image")
    .map((part) => String(part.mediaType ?? "image"));
}

function piecesTokens(pieces: ContextPiece[]): number {
  return pieces.reduce((sum, piece) => sum + estimate(piece.text), 0);
}

/** Whether a piece went in the system prompt, else in `<felis-context>`. */
export const inSystem = (instructions: string, piece: ContextPiece) =>
  instructions.includes(piece.text);

/** The pieces' tokens, by where they were sent. */
export function piecesWhere(instructions: string, pieces: ContextPiece[]) {
  const system = pieces.filter((piece) => inSystem(instructions, piece));
  const messages = pieces.filter((piece) => !inSystem(instructions, piece));
  return { system: piecesTokens(system), messages: piecesTokens(messages) };
}

/** The system prompt without the pieces it carries, shown on their own. */
export function systemTokens(instructions: string, pieces: ContextPiece[]) {
  const inside = piecesWhere(instructions, pieces).system;
  return Math.max(0, estimate(instructions) - inside);
}

/**
 * What a step sent, by category: estimated from the text, then scaled to the
 * provider's own count when it gave one.
 */
export function composition(input: {
  instructions: string;
  pieces: ContextPiece[];
  tools: unknown;
  messages: SentMessage[];
  inputTokens: number | null;
}): { composition: Composition; measured: boolean } {
  const sizes = emptyComposition();
  const where = piecesWhere(input.instructions, input.pieces);
  sizes.context = where.system + where.messages;
  sizes.system = Math.max(0, estimate(input.instructions) - where.system);
  sizes.tools = estimate(json(input.tools));
  for (const message of input.messages) {
    const one = messageSizes(message);
    for (const key of contextCategories) sizes[key] += one[key];
  }
  // Counted once, as context, not again in the message that carried it.
  sizes.messages = Math.max(0, sizes.messages - where.messages);
  const total = contextCategories.reduce((sum, key) => sum + sizes[key], 0);
  if (!input.inputTokens || total === 0) {
    return { composition: sizes, measured: false };
  }
  const scale = input.inputTokens / total;
  for (const key of contextCategories)
    sizes[key] = Math.round(sizes[key] * scale);
  return { composition: sizes, measured: true };
}
