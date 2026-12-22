import {
  type AgentAppearance,
  type AgentHeader,
  isMcpToolName,
  type Locale,
} from "@felis/shared";
import type { ModelMessage } from "ai";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { proposalRefusal } from "../mcp/proposal.ts";
import { projectProposalRefusal } from "../projects/project-proposal.ts";
import { runsAction } from "./actions.ts";
import type { ExecuteDeps, Job } from "./execute.ts";
import { handoverAsk, handoverToolName } from "./handover.ts";
import { isLookup, runLookup } from "./lookups.ts";
import { type McpRunTool, resolveMcpCall } from "./mcp-catalog.ts";
import { htmlRefused } from "./show-html.ts";
import { shownUi, uiRefused } from "./show-ui.ts";
import { cardFromCall, isCardTool } from "./tools.ts";

export type Pending = { toolCallId: string; toolName: string; input: unknown };

type CardAgent = { memberId: string; appearance: AgentAppearance };

/** Tool calls of the last step that have no result yet. */
export function openCalls(steps: ModelMessage[]): Pending[] {
  const last = steps.at(-1);
  if (last?.role !== "assistant" || typeof last.content === "string") {
    return [];
  }
  return last.content.flatMap((part) =>
    part.type === "tool-call"
      ? [
          {
            toolCallId: part.toolCallId,
            toolName: part.toolName,
            input: part.input,
          },
        ]
      : [],
  );
}

export const secondCard = (locale: Locale) =>
  translate(locale, "runs:model.secondCard");

/** The first valid card proposed since the latest human steer, if any. */
export function firstCard(steps: ModelMessage[], agent: CardAgent) {
  let start = 0;
  for (let index = steps.length - 1; index >= 0; index -= 1) {
    if (steps[index]?.role === "user") {
      start = index + 1;
      break;
    }
  }
  for (let end = start + 1; end <= steps.length; end += 1) {
    for (const call of openCalls(steps.slice(0, end))) {
      const card = cardFromCall(call, agent);
      if (card) return { callId: call.toolCallId, card };
    }
  }
  return undefined;
}

/** Cards whose refusal is explained to the model, which may then retry. */
export const correctableCards = new Set([
  "show_ui",
  "show_html",
  "propose_mcp_server",
  "propose_project",
]);

function cardResult(
  call: Pending,
  steps: ModelMessage[],
  agent: CardAgent,
  locale: Locale,
) {
  const kept = firstCard(steps, agent)?.callId;
  if (kept === call.toolCallId)
    return translate(locale, "runs:model.cardWillShow");
  // Nothing to fix once the message has its card.
  if (kept !== undefined) return secondCard(locale);
  if (call.toolName === "propose_mcp_server") {
    const refusal = proposalRefusal(call.input, locale);
    if (refusal) return refusal;
  }
  if (call.toolName === "propose_project") {
    const refusal = projectProposalRefusal(call.input, locale);
    if (refusal) return refusal;
  }
  if (call.toolName === "show_html") {
    const refusal = htmlRefused(call.input, locale);
    if (refusal) return refusal;
  }
  if (call.toolName !== "show_ui")
    return translate(locale, "runs:model.cardRefused");
  const shown = shownUi(call.input);
  return "card" in shown
    ? translate(locale, "runs:model.cardRefused")
    : uiRefused(shown, locale);
}

/**
 * The results felis gives itself, with no computer and no human: skills,
 * cards, and calls of tools it does not have. Only the computer and `ask_user`
 * are left open, so that no run waits for something nobody can give.
 */
export async function ownResults(
  deps: ExecuteDeps,
  job: Job,
  steps: ModelMessage[],
  agent: CardAgent & {
    header: AgentHeader;
    offered: McpRunTool[];
    offeredTools?: ReadonlySet<string> | undefined;
  },
): Promise<Map<string, string>> {
  const results = new Map<string, string>();
  const locale = workspaceLocale(deps.db, job.workspaceId);
  for (const call of openCalls(steps)) {
    const { toolCallId, toolName } = call;
    if (toolName === "ask_user") continue;
    if (toolName === handoverToolName) {
      if (handoverAsk(job.agentMemberId, call.input)) continue;
      results.set(
        toolCallId,
        translate(locale, "runs:model.handoverMalformed"),
      );
      continue;
    }
    // An action gets its result from its journal line; a tool nobody has
    // never reaches the journal.
    if (
      runsAction(toolName) &&
      (!isMcpToolName(toolName) ||
        resolveMcpCall(deps.db, { ...job, header: agent.header }, call))
    ) {
      continue;
    }
    // Checked after the journal: a tool that ran keeps its result, even if
    // it is no longer offered by the time the step settles.
    if (agent.offeredTools && !agent.offeredTools.has(toolName)) {
      results.set(
        toolCallId,
        translate(locale, "runs:model.unknownTool", { name: toolName }),
      );
    } else if (isLookup(toolName)) {
      const where = { deps, job, offered: agent.offered };
      results.set(toolCallId, await runLookup(where, call));
    } else if (isCardTool(toolName)) {
      results.set(toolCallId, cardResult(call, steps, agent, locale));
    } else {
      results.set(
        toolCallId,
        translate(locale, "runs:model.unknownTool", { name: toolName }),
      );
    }
  }
  return results;
}
