import {
  type GatewayConnectionConfig,
  gatewayConnectionConfigSchema,
  isScreenToolName,
  type Locale,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import type { Logger } from "pino";
import type { Database } from "../db/database.ts";
import { gatewayConnection } from "../db/schema.ts";
import { type TextKey, translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import {
  type RunProgressEvent,
  type RunProgressJob,
  runProgressEventSchema,
} from "../runs/progress.ts";
import { chatOfThread, type GatewayChatRow } from "./conversation.ts";
import { sendToChat } from "./send.ts";
import type { GatewayAdapter } from "./types.ts";

export type ProgressState = {
  lastTool: Map<string, string>;
  streamText: Map<string, string>;
  streams: Set<string>;
};

export function createProgressState(): ProgressState {
  return {
    lastTool: new Map(),
    streamText: new Map(),
    streams: new Set(),
  };
}

export type ProgressDeps = {
  db: Database;
  logger: Logger;
  adapterFor(connectionId: string): GatewayAdapter | undefined;
  progress: ProgressState;
};

type ProgressContext = {
  chat: GatewayChatRow;
  adapter: GatewayAdapter;
  config: GatewayConnectionConfig;
  locale: Locale;
};

const toolKeys: Record<string, TextKey> = {
  bash: "gateway:tools.bash",
  read_file: "gateway:tools.readFile",
  write_file: "gateway:tools.writeFile",
  edit_file: "gateway:tools.editFile",
  python: "gateway:tools.python",
  lsp: "gateway:tools.lsp",
  delegate_task: "gateway:tools.delegate",
  use_skill: "gateway:tools.skill",
  list_skills: "gateway:tools.skill",
  write_skill: "gateway:tools.skill",
  find_tools: "gateway:tools.findTools",
  propose_mcp_server: "gateway:tools.proposeMcp",
  web_search: "gateway:tools.webSearch",
  web_fetch: "gateway:tools.webFetch",
  remember: "gateway:tools.memory",
  update_memory: "gateway:tools.memory",
  forget_memory: "gateway:tools.memory",
  search_memory: "gateway:tools.memory",
  search_library: "gateway:tools.searchLibrary",
  read_note: "gateway:tools.searchLibrary",
  write_note: "gateway:tools.searchLibrary",
  delete_note: "gateway:tools.searchLibrary",
  show_ui: "gateway:tools.showUi",
  show_html: "gateway:tools.showHtml",
  ask_user: "gateway:tools.askUser",
  ask_choices: "gateway:tools.askChoices",
  propose_profile: "gateway:tools.proposeProfile",
};

function humanizeTool(tool: string): string {
  const words = tool
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .toLowerCase();
  return words.slice(0, 1).toUpperCase() + words.slice(1);
}

/** The short chat message for a tool starting, without any argument. */
export function toolNotice(locale: Locale, tool: string): string {
  const key = isScreenToolName(tool)
    ? "gateway:tools.screen"
    : Object.hasOwn(toolKeys, tool)
      ? toolKeys[tool]
      : undefined;
  if (key) return translate(locale, key);
  return translate(locale, "gateway:tools.other", { tool: humanizeTool(tool) });
}

function resolveContext(
  deps: ProgressDeps,
  job: RunProgressJob,
): ProgressContext | undefined {
  const chat = chatOfThread(deps.db, job.threadId);
  if (!chat) return undefined;
  const adapter = deps.adapterFor(chat.connectionId);
  if (!adapter) return undefined;
  const connection = deps.db
    .select()
    .from(gatewayConnection)
    .where(eq(gatewayConnection.id, chat.connectionId))
    .get();
  if (!connection) return undefined;
  const parsed = gatewayConnectionConfigSchema.safeParse(connection.configJson);
  if (!parsed.success) {
    deps.logger.warn(
      { err: parsed.error, connectionId: connection.id },
      "Gateway connection config is invalid",
    );
    return undefined;
  }
  return {
    chat,
    adapter,
    config: parsed.data,
    locale: workspaceLocale(deps.db, job.workspaceId),
  };
}

async function notifyTool(
  deps: ProgressDeps,
  context: ProgressContext,
  job: RunProgressJob,
  tool: string | null,
): Promise<void> {
  if (tool === null || context.config.toolNotices === false) return;
  if (deps.progress.lastTool.get(job.runId) === tool) return;
  deps.progress.lastTool.set(job.runId, tool);
  await sendToChat(
    context.adapter,
    context.chat,
    toolNotice(context.locale, tool),
  );
}

async function streamText(
  deps: ProgressDeps,
  context: ProgressContext,
  job: RunProgressJob,
  delta: string,
): Promise<void> {
  if (context.config.streaming !== true) return;
  const { adapter } = context;
  if (!adapter.streamReply || !adapter.finishStream) return;
  const next = `${deps.progress.streamText.get(job.runId) ?? ""}${delta}`;
  deps.progress.streamText.set(job.runId, next);
  const bodyText = next.trim();
  if (!bodyText) return;
  deps.progress.streams.add(job.runId);
  await adapter.streamReply({
    externalChatId: context.chat.externalChatId,
    externalThreadId: context.chat.externalThreadId,
    streamId: job.runId,
    bodyText,
  });
}

/** Follows a run's journal events into its external chat, if it has one. */
export async function deliverProgress(
  deps: ProgressDeps,
  job: RunProgressJob,
  rawEvent: RunProgressEvent,
): Promise<void> {
  const parsed = runProgressEventSchema.safeParse(rawEvent);
  if (!parsed.success) {
    deps.logger.warn(
      { err: parsed.error, runId: job.runId },
      "Invalid Gateway progress event",
    );
    return;
  }
  const context = resolveContext(deps, job);
  if (!context) return;
  if (parsed.data.type === "run.activity") {
    await notifyTool(deps, context, job, parsed.data.tool);
    return;
  }
  await streamText(deps, context, job, parsed.data.delta);
}

/** Forgets what the run told the Gateway about its tools and text. */
export function clearProgress(state: ProgressState, runId: string): void {
  state.lastTool.delete(runId);
  state.streamText.delete(runId);
  state.streams.delete(runId);
}

/** Persists the last streamed text; true when the text was already sent live. */
export async function finishRunStream(
  state: ProgressState,
  runId: string,
  adapter: GatewayAdapter,
  chat: Pick<GatewayChatRow, "externalChatId" | "externalThreadId">,
  finalText: string | undefined,
): Promise<boolean> {
  const active = state.streams.has(runId);
  const fallback = (state.streamText.get(runId) ?? "").trim();
  clearProgress(state, runId);
  if (!active || !adapter.finishStream) return false;
  const text = (finalText ?? fallback).trim() || fallback;
  if (!text) return true;
  await adapter.finishStream({
    externalChatId: chat.externalChatId,
    externalThreadId: chat.externalThreadId,
    streamId: runId,
    bodyText: text,
  });
  return true;
}
