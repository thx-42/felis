import {
  type AgentHeader,
  delegateToolName,
  isMcpToolName,
} from "@felis/shared";
import { seatFileFor } from "../agents/personal-guard.ts";
import { noDeciderFor } from "../approvals/votes.ts";
import { keepFileToolName, performKeepFile } from "../documents/keep-file.ts";
import { AppError } from "../errors.ts";
import { sendComputerFile } from "../gateway/files.ts";
import { gateDanger } from "../guard/danger-gate.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { isMacTool, runMacTool } from "../mac/mac-tools.ts";
import { mailToolName, performMail } from "../mail/mail-tool.ts";
import type { McpAnswer, McpConfirmation } from "../mcp/confirmation.ts";
import { roleNote } from "../permissions/requester.ts";
import { asRequesterOf } from "../roles/requester-of.ts";
import { gateSecrets } from "../secrets/secret-gate.ts";
import { plan } from "./action-plan.ts";
import {
  isComputerTool,
  runComputerTool,
  type ToolOutcome,
} from "./computer-tools.ts";
import { runDelegation } from "./delegate/run.ts";
import type { ExecuteDeps, Job, ToolRequest } from "./execute.ts";
import { runMcpTool } from "./mcp-run.ts";
import { performProjectCall } from "./project-actions.ts";
import { isProjectTool } from "./project-inputs.ts";
import { repeats } from "./repeat-guard.ts";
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
    name === mailToolName ||
    name === keepFileToolName ||
    isComputerTool(name) ||
    isProjectTool(name) ||
    isMacTool(name) ||
    isMcpToolName(name) ||
    name === delegateToolName
  );
}

/** The run's stop signal, and the delegation a sub-agent calls from. */
type Within = { signal: AbortSignal; parentId?: string | undefined };

/**
 * Records, authorizes and, when allowed, runs one action. Returns undefined
 * when the agent has no such tool.
 */
export function actOnCall(
  deps: ExecuteDeps,
  job: Job,
  header: AgentHeader,
  call: ToolRequest,
  within: Within,
) {
  // Weighed for this run's requester, whatever context the call came from.
  return asRequesterOf(deps.db, job, () =>
    actFor(deps, job, header, call, within),
  );
}

async function actFor(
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
  const locale = workspaceLocale(deps.db, job.workspaceId);
  const note = roleNote(locale, planned.asked, guarded.verdict);
  // A role's ask nobody may decide is refused at once, and says why (D-298).
  const alone = note.askFrom === "role" && noDeciderFor(deps.db, job);
  const again = repeats(deps.db, job, {
    ...planned,
    parentId: within.parentId,
  });
  const row = recordCall(deps.db, {
    runId: job.runId,
    threadId: job.threadId,
    callId: call.toolCallId,
    parentId: within.parentId,
    ...planned,
    ...guarded,
    ...((alone || again) && { verdict: "deny" as const }),
    askFrom: alone ? undefined : note.askFrom,
    refusal: again
      ? translate(locale, "runs:model.repeats")
      : alone
        ? translate(locale, "runs:model.roleNobodyDecides")
        : (guarded.refusal ?? note.refusal),
  });
  toolTouched(deps, job, row.id);
  if (guarded.verdict === "allow" && !again) {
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
  if (toolName === mailToolName) return performMail(deps, job, input, locale);
  if (toolName === keepFileToolName) {
    return performKeepFile(deps, job, input, locale);
  }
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
