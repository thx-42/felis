import {
  type AgentHeader,
  apiKeyPresetSchema,
  type Card,
  type ContextPiece,
  type RunUsage,
} from "@felis/shared";
import type { ModelMessage } from "ai";
import { and, eq } from "drizzle-orm";
import type { Logger } from "pino";
import { homeOf } from "../agents/seat.ts";
import { autoCompact } from "../chat/auto-compact.ts";
import type { ComputerAccess } from "../computers/access.ts";
import type { Database } from "../db/database.ts";
import { provider, run } from "../db/schema.ts";
import { observeStep } from "../devtools/observe.ts";
import type { DevtoolsRecorder } from "../devtools/recorder.ts";
import { AppError } from "../errors.ts";
import type { GoalEngine } from "../goals/goal-engine.ts";
import type { MacScreen } from "../mac/mac-screen.ts";
import type { McpAccess, McpUnreachable } from "../mcp/agent-access.ts";
import { accountFor, payerIn } from "../providers/account.ts";
import { requireAgentAllowed } from "../providers/agent-cap.ts";
import type { CodexPool } from "../providers/codex/pool.ts";
import { apiKeyRefOf, conversationHeaders } from "../providers/presets.ts";
import type { Pricing } from "../providers/pricing.ts";
import { requireTurnAllowed } from "../providers/token-cap.ts";
import type { SecretRegistry } from "../secret-registry.ts";
import type { createVault } from "../vault/vault.ts";
import { effortFor } from "./effort.ts";
import { postedChars } from "./finish.ts";
import { appendEvent, reportActivity, runText } from "./journal.ts";
import { type McpRunTool, offeredTools } from "./mcp-catalog.ts";
import { type ModelFactory, type ModelTimeout, modelTimeout } from "./model.ts";
import type { Peers, RunNotices } from "./peers.ts";
import { emitProgress, type OnRunProgress } from "./progress.ts";
import type { ProjectAgents } from "./project-actions.ts";
import { runFileOf } from "./responder.ts";
import { callModel, collect } from "./step-stream.ts";
import { toolsFor } from "./tools.ts";
import { toolsOfRun } from "./tools-of-run.ts";
import type { Wakeups } from "./wakeups.ts";

export type Job = {
  posted?: { messageId: string; userId: string };
  runId: string;
  threadId: string;
  workspaceId: string;
  agentMemberId: string;
  /** Tokens used so far, kept if the run ends early. */
  usage?: RunUsage | undefined;
  /** The parts of the instructions felis adds, for the devtools (D-276). */
  pieces?: ContextPiece[] | undefined;
};

export type ExecuteDeps = {
  pricing?: Pricing | undefined;
  sendGatewayFile?:
    | import("../gateway/types.ts").GatewayService["sendFile"]
    | undefined;
  db: Database;
  computers?: ComputerAccess | undefined;
  projects?: ProjectAgents | undefined;
  mac?: MacScreen | undefined;
  vault: ReturnType<typeof createVault>;
  registry: SecretRegistry;
  logger?: Logger | undefined;
  mcp?: McpAccess | undefined;
  modelFactory: ModelFactory;
  dataDir?: string | undefined;
  /** The Mac app's link of the Mac felis runs on, for `diagnose` (D-289). */
  hostLinkFile?: string | undefined;
  codex?: CodexPool | undefined;
  wakeups: Wakeups;
  notify(workspaceId: string): void;
  /** Follows an answering agent's text and tool activity (Gateway). */
  onProgress?: OnRunProgress | undefined;
  peers?: Peers | undefined;
  notices?: RunNotices | undefined;
  goals?: GoalEngine | undefined;
  /** How long a silent provider may hold a step; tests shorten it. */
  modelTimeout?: ModelTimeout | undefined;
  /** Only on a nightly: records each model call (D-276). */
  devtools?: DevtoolsRecorder | undefined;
};

const flushMs = 80;

/** Reads the agent file at each run (edits apply to the next answer); records its provider and model. */
export async function startRun(
  deps: ExecuteDeps,
  job: Job,
  signal: AbortSignal,
) {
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
  const source = accountFor(db, named, payerIn(db, job.threadId));
  requireAgentAllowed(db, job.runId, job.agentMemberId);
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
  if (job.posted) await autoCompact(deps, job, signal, modelId, named.preset);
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
export async function prepare(
  deps: ExecuteDeps,
  job: Job,
  signal: AbortSignal,
) {
  const { file, source, mcp } = await startRun(deps, job, signal);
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
export function createTextWriter(deps: ExecuteDeps, job: Job, prior = "") {
  let pending = "";
  let writtenAt = 0;
  let separate = prior.trim().length > 0;
  const trailing = prior.endsWith("\n\n") ? 2 : prior.endsWith("\n") ? 1 : 0;
  function flush(): void {
    if (!pending) return;
    const delta = pending;
    appendEvent(deps.db, job.workspaceId, "run.text", {
      runId: job.runId,
      threadId: job.threadId,
      delta,
    });
    pending = "";
    writtenAt = Date.now();
    deps.notify(job.workspaceId);
    emitProgress(deps, job, { type: "run.text", delta });
  }
  return {
    push(delta: string): void {
      if (!delta) return;
      if (separate) {
        if (delta.trim() === "") return;
        separate = false;
        const leading = delta.startsWith("\n\n")
          ? 2
          : delta.startsWith("\n")
            ? 1
            : 0;
        const gap = Math.max(0, 2 - trailing - leading);
        pending += gap > 0 ? `${"\n".repeat(gap)}${delta.trimStart()}` : delta;
      } else {
        pending += delta;
      }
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

type Prepared = Awaited<ReturnType<typeof prepare>>;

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
  const prior = runText(deps.db, job.runId).slice(
    postedChars(deps.db, job.runId),
  );
  const writer = createTextWriter(deps, job, prior);
  let observer: ReturnType<typeof observeStep> | undefined;
  try {
    const tools = toolsFor(
      toolsOfRun(deps, job, {
        header: prepared.file.header,
        mcp: prepared.mcp.offered,
      }),
    );
    const reasoning = effortFor(prepared.file.header, prompt.messages);
    observer = observeStep(
      await deps.devtools?.begin(job, {
        ...prompt,
        tools,
        pieces: job.pieces ?? [],
      }),
    );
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
    const step = await collect(
      result.stream,
      writer,
      agent,
      (tool) => {
        if (tool !== current) reportActivity(deps, job, tool);
        current = tool;
      },
      observer.seen,
    );
    const { messages } = await result.response;
    observer.finish(messages);
    signal.throwIfAborted();
    return { ...step, messages };
  } catch (error) {
    observer?.fail(error);
    throw error;
  } finally {
    writer.flush();
  }
}
