import {
  type AgentAppearance,
  type AgentHeader,
  apiKeyPresetSchema,
  type Card,
  type FixedEffort,
  type RunUsage,
} from "@felis/shared";
import { type ModelMessage, streamText, type ToolSet } from "ai";
import { and, eq } from "drizzle-orm";
import { homeOf } from "../agents/seat.ts";
import type { ComputerAccess } from "../computers/access.ts";
import type { Database } from "../db/database.ts";
import { provider, run } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import type { GoalEngine } from "../goals/goal-engine.ts";
import type { MacScreen } from "../mac/mac-screen.ts";
import type { McpAccess, McpUnreachable } from "../mcp/agent-access.ts";
import { accountFor, speakerIn } from "../providers/account.ts";
import type { CodexPool } from "../providers/codex/pool.ts";
import { apiKeyRefOf, conversationHeaders } from "../providers/presets.ts";
import { requireTurnAllowed } from "../providers/token-cap.ts";
import type { SecretRegistry } from "../secret-registry.ts";
import type { createVault } from "../vault/vault.ts";
import { effortFor } from "./effort.ts";
import { appendEvent, reportActivity } from "./journal.ts";
import { type McpRunTool, offeredTools } from "./mcp-catalog.ts";
import { type ModelFactory, type ModelTimeout, modelTimeout } from "./model.ts";
import type { Peers, RunNotices } from "./peers.ts";
import type { ProjectAgents } from "./project-actions.ts";
import { runFileOf } from "./responder.ts";
import { correctableCards } from "./step-results.ts";
import { cardFromCall, runsInLoop, toolsFor } from "./tools.ts";
import { toolsOfRun } from "./tools-of-run.ts";
import type { Wakeups } from "./wakeups.ts";

export type Job = {
  runId: string;
  threadId: string;
  workspaceId: string;
  agentMemberId: string;
};

export type ExecuteDeps = {
  db: Database;
  /** Both absent without a spawner: agents then have no computer, no project. */
  computers?: ComputerAccess | undefined;
  projects?: ProjectAgents | undefined;
  /** The linked Mac's screen; absent without a spawner (D-198). */
  mac?: MacScreen | undefined;
  vault: ReturnType<typeof createVault>;
  /** Masks vault values before they reach a model, a journal or a log. */
  registry: SecretRegistry;
  /** Absent in most tests: agents then have no MCP server. */
  mcp?: McpAccess | undefined;
  modelFactory: ModelFactory;
  /** Where subscriptions keep their CLI files; Claude runs need it. */
  dataDir?: string | undefined;
  /** Absent when Codex is not available, as in most tests. */
  codex?: CodexPool | undefined;
  /** Open CLI turns waiting on a human. */
  wakeups: Wakeups;
  notify(workspaceId: string): void;
  /** How an agent's message reaches another agent (D-082). */
  peers?: Peers | undefined;
  notices?: RunNotices | undefined;
  /** Lets goals take the turns a tool made due (D-232). */
  goals?: GoalEngine | undefined;
  /** How long a silent provider may hold a step; tests shorten it. */
  modelTimeout?: ModelTimeout | undefined;
};

const flushMs = 80;

/** Reads the agent file at each run (edits apply to the next answer); records its provider and model. */
export async function startRun(deps: ExecuteDeps, job: Job) {
  const { db } = deps;
  const file = await runFileOf(db, job);
  const { provider: providerName, model: modelId } = file.header;
  const named = db
    .select()
    .from(provider)
    .where(
      and(
        eq(provider.workspaceId, homeOf(db, job.agentMemberId)),
        eq(provider.name, providerName),
      ),
    )
    .get();
  if (!named) {
    throw new AppError("UNKNOWN_PROVIDER", "runs:errors.providerGone", {
      params: { name: providerName },
    });
  }
  const source = accountFor(db, named, speakerIn(db, job.threadId));
  requireTurnAllowed(db, job.runId, named);
  db.update(run)
    .set({ providerId: named.id, model: modelId })
    .where(eq(run.id, job.runId))
    .run();
  const { runId, threadId, agentMemberId, workspaceId } = job;
  appendEvent(db, workspaceId, "run.started", {
    runId,
    threadId,
    agentMemberId,
    model: modelId,
  });
  deps.notify(workspaceId);
  return { file, source, mcp: await mcpOf(deps, job, file.header) };
}

export type RunMcp = { offered: McpRunTool[]; unreachable: McpUnreachable[] };

/** Reads the tools of the agent's MCP servers, as they are now. */
async function mcpOf(
  deps: ExecuteDeps,
  job: Job,
  header: AgentHeader,
): Promise<RunMcp> {
  if (!deps.mcp) return { offered: [], unreachable: [] };
  // Its servers are its home's, wherever it works (D-229).
  const workspaceId = homeOf(deps.db, job.agentMemberId);
  const agent = { ...job, workspaceId, header };
  const unreachable = await deps.mcp.refresh(agent);
  return { offered: offeredTools(deps.db, agent), unreachable };
}

/** An API-key run: the agent and the AI SDK model it talks to. */
export async function prepare(deps: ExecuteDeps, job: Job) {
  const { file, source, mcp } = await startRun(deps, job);
  const preset = apiKeyPresetSchema.parse(source.preset);
  const model = deps.modelFactory({
    providerName: source.name,
    baseUrl: source.baseUrl,
    apiKey: deps.vault.resolve(source.workspaceId, apiKeyRefOf(source)),
    modelId: file.header.model,
    preset,
    headers: conversationHeaders(preset, job.threadId),
  });
  return { model, file, mcp };
}

/** Groups the text deltas, so the journal gets a few events per second. */
export function createTextWriter(deps: ExecuteDeps, job: Job) {
  let pending = "";
  let writtenAt = 0;
  function flush(): void {
    if (!pending) return;
    appendEvent(deps.db, job.workspaceId, "run.text", {
      runId: job.runId,
      threadId: job.threadId,
      delta: pending,
    });
    pending = "";
    writtenAt = Date.now();
    deps.notify(job.workspaceId);
  }
  return {
    push(delta: string): void {
      pending += delta;
      if (Date.now() - writtenAt >= flushMs) flush();
    },
    flush,
  };
}

export type ToolRequest = {
  toolCallId: string;
  toolName: string;
  input: unknown;
};

export type Step = {
  usage: RunUsage | undefined;
  card: Card | undefined;
  /** Calls of the tools that run: they need authorizing, then executing. */
  calls: ToolRequest[];
  /** The step as the model should see it again: text and tool calls. */
  messages: ModelMessage[];
};

type Agent = { memberId: string; appearance: AgentAppearance };

type Prepared = Awaited<ReturnType<typeof prepare>>;

function callModel(
  timeout: ModelTimeout,
  model: Prepared["model"],
  prompt: { instructions: string; messages: ModelMessage[] },
  tools: ToolSet,
  signal: AbortSignal,
  reasoning: FixedEffort | undefined,
) {
  return streamText({
    model,
    ...prompt,
    tools,
    abortSignal: signal,
    timeout,
    ...(reasoning === undefined ? {} : { reasoning }),
    // Errors also come through the stream, where they are rethrown.
    onError: () => undefined,
  });
}

/** Reads the stream: text goes to the journal, tool calls are sorted. */
async function collect(
  stream: ReturnType<typeof callModel>["stream"],
  writer: ReturnType<typeof createTextWriter>,
  agent: Agent,
  using: (tool: string) => void,
): Promise<Omit<Step, "messages">> {
  const step: Omit<Step, "messages"> = {
    usage: undefined,
    card: undefined,
    calls: [],
  };
  let refused = false;
  let wrote = false;
  for await (const part of stream) {
    if (part.type === "text-delta") {
      writer.push(part.text);
      wrote ||= part.text.trim() !== "";
    }
    if (part.type === "error") throw part.error;
    // A tool shows as soon as the model starts writing its input.
    if (part.type === "tool-input-start" || part.type === "tool-call") {
      writer.flush();
      using(part.toolName);
    }
    if (part.type === "tool-call" && runsInLoop(part.toolName)) {
      step.calls.push(part);
    } else if (part.type === "tool-call") {
      const card = cardFromCall(part, agent);
      step.card ??= card;
      // A rejected interface or proposal goes back to the model, with what
      // is wrong, so it can fix it on the next step.
      if (!card && correctableCards.has(part.toolName)) step.calls.push(part);
      else refused ||= card === undefined;
    }
    if (part.type === "finish") {
      const { inputTokens, outputTokens } = part.totalUsage;
      step.usage = {
        ...(inputTokens !== undefined && { inputTokens }),
        ...(outputTokens !== undefined && { outputTokens }),
      };
    }
  }
  if (refused && !step.card && !wrote && step.calls.length === 0) {
    throw new AppError("MODEL_BAD_TOOL_CALL", "runs:errors.badToolCall");
  }
  return step;
}

/** Streams one model step into the journal. Throws on any model failure. */
export async function streamStep(
  deps: ExecuteDeps,
  job: Job,
  input: {
    prepared: Prepared;
    prompt: { instructions: string; messages: ModelMessage[] };
    signal: AbortSignal;
  },
): Promise<Step> {
  const { prepared, prompt, signal } = input;
  signal.throwIfAborted();
  const writer = createTextWriter(deps, job);
  try {
    const tools = toolsFor(
      toolsOfRun(deps, job, {
        header: prepared.file.header,
        mcp: prepared.mcp.offered,
      }),
    );
    const reasoning = effortFor(prepared.file.header, prompt.messages);
    const result = callModel(
      deps.modelTimeout ?? modelTimeout,
      prepared.model,
      prompt,
      tools,
      signal,
      reasoning,
    );
    const agent = {
      memberId: job.agentMemberId,
      appearance: prepared.file.header.appearance,
    };
    let current: string | null = null;
    reportActivity(deps, job, current);
    const step = await collect(result.stream, writer, agent, (tool) => {
      if (tool !== current) reportActivity(deps, job, tool);
      current = tool;
    });
    const { messages } = await result.response;
    signal.throwIfAborted();
    return { ...step, messages };
  } finally {
    writer.flush();
  }
}
