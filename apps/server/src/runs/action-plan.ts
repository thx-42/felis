import { type AgentHeader, delegateToolName } from "@felis/shared";
import { fileAction, fileSummary } from "../gateway/files.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { isMacTool } from "../mac/mac-tools.ts";
import { mailSummary, mailToolName } from "../mail/mail-tool.ts";
import { authorize, type Verdict } from "../permissions/authorize.ts";
import {
  computerToolActions,
  isComputerTool,
  summarize,
} from "./computer-tools.ts";
import { delegateInput } from "./delegate/spec.ts";
import type { ExecuteDeps, Job, ToolRequest } from "./execute.ts";
import { mcpCallVerdict, resolveMcpCall } from "./mcp-catalog.ts";
import { planning } from "./plan.ts";
import { planProjectCall } from "./project-actions.ts";
import { isProjectTool, projectToolActions } from "./project-inputs.ts";

export type Planned = {
  toolName: string;
  input: unknown;
  summary: string;
  verdict: Verdict;
  /** An action that can do harm if an outside text asked for it (D-227). */
  risky: boolean;
  /** What authorize() weighed, for the requester's role (D-297). */
  asked: { action: string; mcp?: { readOnly: boolean } };
};

const summaryLimit = 200;

/** Handing a task to a sub-agent: what authorize() says of it. */
function planDelegate(
  deps: ExecuteDeps,
  job: Job,
  header: AgentHeader,
  call: { input: unknown; planning: boolean },
): Planned | undefined {
  const parsed = delegateInput.safeParse(call.input);
  if (!parsed.success) return undefined;
  const verdict = authorize({
    actorMemberId: job.agentMemberId,
    targetMemberId: job.agentMemberId,
    action: "task.delegate",
    powers: deps.computers ? header : undefined,
    delegate: parsed.data.provider,
    planning: call.planning,
  });
  return {
    toolName: delegateToolName,
    input: call.input,
    summary: parsed.data.task,
    verdict,
    risky: true,
    asked: { action: "task.delegate" },
  };
}

/** What a call is, and authorize()'s verdict; undefined for no such tool. */
export function plan(
  deps: ExecuteDeps,
  job: Job,
  header: AgentHeader,
  call: ToolRequest,
): Planned | undefined {
  const isPlanning = planning(deps.db, job.threadId);
  const { toolName, input } = call;
  if (toolName === delegateToolName) {
    return planDelegate(deps, job, header, { input, planning: isPlanning });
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
      asked: { action },
    };
  }
  if (toolName === mailToolName) {
    const verdict = authorize({
      actorMemberId: job.agentMemberId,
      targetMemberId: job.agentMemberId,
      action: "mail.send",
      planning: isPlanning,
    });
    const locale = workspaceLocale(deps.db, job.workspaceId);
    const summary = mailSummary(input, locale);
    const asked = { action: "mail.send" };
    return { toolName, input, summary, verdict, risky: true, asked };
  }
  if (isMacTool(toolName)) {
    const verdict = authorize({
      actorMemberId: job.agentMemberId,
      targetMemberId: job.agentMemberId,
      action: "computer.host",
      powers: deps.mac ? header : undefined,
      planning: isPlanning,
    });
    const asked = { action: "computer.host" };
    return { toolName, input, summary: toolName, verdict, risky: true, asked };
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
        asked: { action: projectToolActions[toolName] ?? "project.read" },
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
    asked: { action: "mcp.call", mcp: { readOnly: found.tool.readOnly } },
  };
}
