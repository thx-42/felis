import type { McpTool } from "@felis/shared";
import {
  type Client,
  isInputRequiredResult,
} from "@modelcontextprotocol/client";
import { z } from "zod";
import { AppError } from "../errors.ts";
import { type McpConfirmation, readConfirmation } from "./confirmation.ts";

const DESCRIPTION_LIMIT = 4000;

export type McpCallResult = {
  isError: boolean;
  text: string;
  images: { mimeType: string; data: string }[];
  /** Set when the server waits for a human before it answers. */
  confirmation?: McpConfirmation;
};

const callResultSchema = z.object({
  content: z
    .array(
      z.object({
        type: z.string(),
        text: z.string().optional(),
        data: z.string().optional(),
        mimeType: z.string().optional(),
      }),
    )
    .optional(),
  structuredContent: z.unknown().optional(),
  isError: z.boolean().optional(),
});

const MAX_TOOL_PAGES = 50;
const MAX_TOOLS = 500;
const MAX_TEXT_CHARS = 256_000;
const MAX_IMAGES = 8;
const MAX_IMAGE_CHARS = 4_000_000;

/** Follows `nextCursor` until every tool of the server has been read. */
export async function fetchTools(client: Client): Promise<McpTool[]> {
  const tools: McpTool[] = [];
  let cursor: string | undefined;
  let pages = 0;
  do {
    pages += 1;
    const page = await client.listTools(
      cursor === undefined ? undefined : { cursor },
    );
    for (const tool of page.tools) {
      if (tools.length >= MAX_TOOLS) return tools;
      const title = tool.title ?? tool.annotations?.title;
      tools.push({
        name: tool.name,
        ...(title && { title: title.slice(0, 80) }),
        description: (tool.description ?? "").slice(0, DESCRIPTION_LIMIT),
        readOnly: tool.annotations?.readOnlyHint === true,
        inputSchema: tool.inputSchema,
      });
    }
    cursor = page.nextCursor;
  } while (cursor !== undefined && pages < MAX_TOOL_PAGES);
  return tools;
}

function waiting(result: unknown): McpCallResult {
  const confirmation = readConfirmation(result);
  if (!confirmation) {
    throw new AppError(
      "MCP_UNSUPPORTED_QUESTION",
      "mcp:errors.unsupportedQuestion",
    );
  }
  return { isError: false, text: "", images: [], confirmation };
}

/**
 * The definition a call is made with, without its output schema: the SDK
 * would also hold a server's question (`input_required`) against it.
 */
export function callDefinition(tools: McpTool[], name: string) {
  const known = tools.find((tool) => tool.name === name);
  return {
    name,
    inputSchema: { ...known?.inputSchema, type: "object" as const },
  };
}

/** A tool's answer, as text and images: other blocks are only named. */
export function toCallResult(result: unknown): McpCallResult {
  if (isInputRequiredResult(result)) return waiting(result);
  const answer = callResultSchema.parse(result);
  const texts: string[] = [];
  const images: McpCallResult["images"] = [];
  for (const block of answer.content ?? []) {
    if (block.type === "text") texts.push(block.text ?? "");
    else if (
      block.type === "image" &&
      block.mimeType &&
      block.data &&
      images.length < MAX_IMAGES &&
      block.data.length <= MAX_IMAGE_CHARS
    ) {
      images.push({ mimeType: block.mimeType, data: block.data });
    } else texts.push(`[${block.type}]`);
  }
  let text = texts.join("\n");
  if (text === "" && answer.structuredContent !== undefined) {
    text = JSON.stringify(answer.structuredContent);
  }
  if (text.length > MAX_TEXT_CHARS) text = text.slice(0, MAX_TEXT_CHARS);
  return { isError: answer.isError === true, text, images };
}
