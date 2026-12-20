import {
  type AgentHeader,
  delegateToolName,
  isMcpToolName,
} from "@felis/shared";
import { seatFileFor } from "../agents/personal-guard.ts";
import { AppError } from "../errors.ts";
import { fileAction, fileSummary, sendComputerFile } from "../gateway/files.ts";
import { gateDanger } from "../guard/danger-gate.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { isMacTool, runMacTool } from "../mac/mac-tools.ts";
import type { McpAnswer, McpConfirmation } from "../mcp/confirmation.ts";
import { authorize, type Verdict } from "../permissions/authorize.ts";
import { gateSecrets } from "../secrets/secret-gate.ts";
import {
  computerToolActions,
  isComputerTool,
  runComputerTool,
  summarize,
  type ToolOutcome,
} from "./computer-tools.ts";
import { runDelegation } from "./delegate/run.ts";
import { delegateInput } from "./delegate/spec.ts";
import type { ExecuteDeps, Job, ToolRequest } from "./execute.ts";
import { mcpCallVerdict, resolveMcpCall } from "./mcp-catalog.ts";
import { runMcpTool } from "./mcp-run.ts";
import { planning } from "./plan.ts";
import { performProjectCall, planProjectCall } from "./project-actions.ts";
import { isProjectTool, projectToolActions } from "./project-inputs.ts";
import {
  awaitConfirmation,
  completeCall,
  failCall,
  recordCall,
} from "./tool-calls.ts";
import { toolTouched } from "./touched.ts";

/** Calls that act: on the agent's computer, or through an MCP server. */
export function runsAction(name: string): boolean {
  return (
    name === "send_file" ||
    isComputerTool(name) ||
    isProjectTool(name) ||
    isMacTool(name) ||
    isMcpToolName(name) ||
    name === delegateToolName
  );
}

type Planned = {
  toolName: string;
  input: unknown;
  summary: string;
  verdict: Verdict;
  /** An action that can do harm if an outside text asked for it (D-227). */
  risky: boolean;
};

const summaryLimit = 200;

/** What a call is, and authorize()'s verdict; undefined for no such tool. */
function plan(
  deps: ExecuteDeps,
  job: Job,
  header: AgentHeader,
  call: ToolRequest,
): Planned | undefined {
  const isPlanning = planning(deps.db, job.threadId);
  const { toolName, input } = call;
  if (toolName === delegateToolName) {
    const parsed = delegateInput.safeParse(input);
    if (!parsed.success) return undefined;
    const verdict = authorize({
      actorMemberId: job.agentMemberId,
      targetMemberId: job.agentMemberId,
      action: "task.delegate",
      powers: deps.computers ? header : undefined,
      delegate: parsed.data.provider,
      planning: isPlanning,
    });
    return {
      toolName,
      input,
      summary: parsed.data.task,
      verdict,
      risky: true,
    };
  }
  if (toolName === "send_file" || isComputerTool(toolName)) {
    const action =
      toolName === "send_file"
        ? fileAction(input)
        : computerToolActions[toolName];
    const verdict = authorize({
      actorMemberId: job.agentMemberId,
      targetMemberId: job.agentMemberId,
      action,
      powers: deps.computers ? header : undefined,
      planning: isPlanning,
    });
    return {
      toolName,
      input,
      summary:
        toolName === "send_file"
          ? fileSummary(input, workspaceLocale(deps.db, job.workspaceId))
          : summarize(toolName, input),
      verdict,
      risky: action !== "computer.read" && action !== "message.post",
    };
  }
  if (isMacTool(toolName)) {
    const verdict = authorize({
      actorMemberId: job.agentMemberId,
      targetMemberId: job.agentMemberId,
      action: "computer.host",
      powers: deps.mac ? header : undefined,
      planning: isPlanning,
    });
    return { toolName, input, summary: toolName, verdict, risky: true };
  }
  if (isProjectTool(toolName)) {
    const planned = planProjectCall(deps, job, {
      header,
      call: { toolName, input },
      planning: isPlanning,
    });
    return (
      planned && {
        toolName,
        input,
        ...planned,
        risky: projectToolActions[toolName] !== "project.read",
      }
    );
  }
  return planMcp(deps, job, header, call);
}

/** A call to a server's tool: read-only ones are not dangerous. */
function planMcp(
  deps: ExecuteDeps,
  job: Job,
  header: AgentHeader,
  call: ToolRequest,
): Planned | undefined {
  const isPlanning = planning(deps.db, job.threadId);
  const resolved = resolveMcpCall(deps.db, { ...job, header }, call);
  if (!resolved) return undefined;
  const { found, args } = resolved;
  const verdict = mcpCallVerdict(found, {
    agentMemberId: job.agentMemberId,
    header,
    planning: isPlanning,
  });
  const text = Object.keys(args).length === 0 ? "" : JSON.stringify(args);
  return {
    toolName: found.name,
    input: args,
    summary: text.slice(0, summaryLimit),
    verdict,
    risky: !found.tool.readOnly,
  };
}

/** The run's stop signal, and the delegation a sub-agent calls from. */
type Within = { signal: AbortSignal; parentId?: string | undefined };

/**
 * Records, authorizes and, when allowed, runs one action. Returns undefined
 * when the agent has no such tool.
 */
export async function actOnCall(
  deps: ExecuteDeps,
  job: Job,
  header: AgentHeader,
  call: ToolRequest,
  within: Within,
) {
  if (!runsAction(call.toolName)) return undefined;
  const planned = plan(deps, job, header, call);
  if (!planned) return undefined;
  // A call that names a login first passes the guard (D-096).
  const secured = await gateSecrets(deps, job, planned);
  // Then, for a dangerous action, the same guard reads what reached the run.
  const guarded =
    secured.verdict === "allow" && secured.guard === undefined
      ? await gateDanger(deps, job, planned)
      : secured;
  const row = recordCall(deps.db, {
    runId: job.runId,
    threadId: job.threadId,
    callId: call.toolCallId,
    parentId: within.parentId,
    ...planned,
    ...guarded,
  });
  toolTouched(deps, job, row.id);
  if (guarded.verdict === "allow") {
    const { signal } = within;
    await execute(deps, job, row.id, { ...planned, signal });
  }
  return row;
}

async function perform(
  deps: ExecuteDeps,
  job: Job,
  callRowId: string,
  call: ActionCall,
): Promise<ToolOutcome & { confirmation?: McpConfirmation | undefined }> {
  const locale = workspaceLocale(deps.db, job.workspaceId);
  const { toolName, input, signal } = call;
  // A delegation never waits for a human, so a decision never starts one.
  if (toolName === delegateToolName && signal) {
    return runDelegation(deps, job, { id: callRowId, input, signal });
  }
  if (isMcpToolName(toolName)) {
    const { header } = await seatFileFor(deps.db, job);
    const { images, ...outcome } = await runMcpTool(deps, job, {
      header,
      call,
      locale,
    });
    deps.mcp?.keepImages(callRowId, images);
    return outcome;
  }
  if (isMacTool(toolName) && deps.mac) {
    const { header } = await seatFileFor(deps.db, job);
    const { images, ...outcome } = await runMacTool(
      { db: deps.db, mac: deps.mac },
      { ...job, toolName, input, agentName: header.name },
      locale,
    );
    deps.mcp?.keepImages(callRowId, images);
    return outcome;
  }
  if (isProjectTool(toolName)) {
    return performProjectCall(deps, job, { toolName, input }, locale);
  }
  if (toolName === "send_file")
    return sendComputerFile(deps, job, input, locale);
  if (!deps.computers || !isComputerTool(toolName)) {
    throw new AppError("NO_COMPUTER", "runs:errors.noComputer");
  }
  const { images, ...outcome } = await runComputerTool(
    deps.computers,
    job.agentMemberId,
    { toolName, input },
    locale,
  );
  if (images) deps.mcp?.keepImages(callRowId, images);
  return outcome;
}

type ActionCall = {
  toolName: string;
  input: unknown;
  /** What a human answered to an MCP server's confirmation of this call. */
  answer?: McpAnswer | undefined;
  signal?: AbortSignal | undefined;
};

/**
 * Runs one allowed call; a failure goes back to the agent, not the run. An
 * MCP server may ask a human first: the call then waits again.
 */
export async function execute(
  deps: ExecuteDeps,
  job: Job,
  callRowId: string,
  call: ActionCall,
): Promise<void> {
  try {
    const { confirmation, ...outcome } = await perform(
      deps,
      job,
      callRowId,
      call,
    );
    if (confirmation) awaitConfirmation(deps.db, callRowId, confirmation);
    else completeCall(deps.db, callRowId, outcome);
  } catch (error) {
    const locale = workspaceLocale(deps.db, job.workspaceId);
    const reason =
      error instanceof AppError
        ? error.messageIn(locale)
        : error instanceof Error
          ? error.message
          : String(error);
    failCall(
      deps.db,
      callRowId,
      translate(locale, "runs:model.callFailed", {
        reason: deps.registry.mask(reason),
      }),
    );
  }
  toolTouched(deps, job, callRowId);
}
