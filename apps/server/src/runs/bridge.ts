import type { AgentHeader, Card } from "@felis/shared";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { proposalRefusal } from "../mcp/proposal.ts";
import { projectProposalRefusal } from "../projects/project-proposal.ts";
import { asRequesterOf } from "../roles/requester-of.ts";
import { actOnCall, runsAction } from "./actions.ts";
import type { ExecuteDeps, Job } from "./execute.ts";
import { handoverAsk, handoverToolName } from "./handover.ts";
import { takeSteers } from "./held.ts";
import { reportActivity } from "./journal.ts";
import { isLookup, runLookup } from "./lookups.ts";
import type { McpRunTool } from "./mcp-catalog.ts";
import { pauseRun, postText } from "./pause.ts";
import { shownUi, uiRefused } from "./show-ui.ts";
import { secondCard } from "./step-results.ts";
import { callOf } from "./tool-calls.ts";
import { askUserInput, cardFromCall, isCardTool } from "./tools.ts";
import { cardAgentOf } from "./ui-policy.ts";

/** A call of one of our tools, made by a subscription CLI (D-040, D-041). */
export type CliToolCall = { callId: string; toolName: string; input: unknown };

/** What a CLI turn keeps between its tool calls. */
export type CliTurn = {
  job: Job;
  header: AgentHeader;
  /** The MCP tools the turn was opened with. */
  mcp?: McpRunTool[];
  signal: AbortSignal;
  /** The first card the agent proposed; it ends the turn's message. */
  card?: Card | undefined;
};

/** Waits for a human, the turn staying open; returns the answer, if any. */
async function waitForHuman(deps: ExecuteDeps, turn: CliTurn) {
  deps.notify(turn.job.workspaceId);
  return deps.wakeups.wait(turn.job.runId, turn.signal);
}

async function askUser(deps: ExecuteDeps, turn: CliTurn, input: unknown) {
  const locale = workspaceLocale(deps.db, turn.job.workspaceId);
  const question = askUserInput.safeParse(input);
  if (!question.success) {
    return translate(locale, "runs:model.questionMalformed", {
      detail: question.error.message,
    });
  }
  const { options = [], details, multiple = false } = question.data;
  pauseRun(deps.db, turn.job, {
    question: question.data.question,
    card: {
      kind: "choices",
      question: question.data.question,
      options,
      ...(details === undefined ? {} : { details }),
      multiple,
    },
  });
  const answer = await waitForHuman(deps, turn);
  return answer ?? translate(locale, "runs:model.noAnswer");
}

/** The agent waits, its turn open, while the human uses its computer. */
async function handOver(deps: ExecuteDeps, turn: CliTurn, input: unknown) {
  const locale = workspaceLocale(deps.db, turn.job.workspaceId);
  const handed = handoverAsk(turn.job.agentMemberId, input);
  if (!handed) return translate(locale, "runs:model.handoverMalformed");
  pauseRun(deps.db, turn.job, handed);
  const answer = await waitForHuman(deps, turn);
  return answer ?? translate(locale, "runs:model.noAnswer");
}

async function act(deps: ExecuteDeps, turn: CliTurn, call: CliToolCall) {
  const locale = workspaceLocale(deps.db, turn.job.workspaceId);
  const unknown = translate(locale, "runs:model.unknownTool", {
    name: call.toolName,
  });
  if (!runsAction(call.toolName)) return { text: unknown };
  // What the agent wrote before acting shows above the action.
  postText(deps.db, turn.job);
  const asked = {
    toolCallId: call.callId,
    toolName: call.toolName,
    input: call.input,
  };
  const row = await actOnCall(deps, turn.job, turn.header, asked, {
    signal: turn.signal,
  });
  if (!row) return { text: unknown };
  // Our approval, or the confirmation the server asks for.
  if (callOf(deps.db, row.id)?.status === "pending") {
    pauseRun(deps.db, turn.job);
    await waitForHuman(deps, turn);
  }
  const settled = callOf(deps.db, row.id);
  return {
    text: settled?.resultText ?? translate(locale, "runs:model.noResult"),
    images: deps.mcp?.takeImages(row.id),
  };
}

export type CliResult = {
  text: string;
  images?: { mimeType: string; data: string }[] | undefined;
};

/**
 * Runs one of our tools for a CLI and returns what the model reads back: the
 * same permissions, journal and approvals as the AI SDK loop.
 */
export async function runCliTool(
  deps: ExecuteDeps,
  turn: CliTurn,
  call: CliToolCall,
): Promise<CliResult> {
  turn.signal.throwIfAborted();
  reportActivity(deps, turn.job, call.toolName);
  try {
    // A CLI's process is shared: its callback may carry another run's context.
    const result = await asRequesterOf(deps.db, turn.job, async () =>
      runsAction(call.toolName)
        ? await act(deps, turn, call)
        : { text: await dispatch(deps, turn, call) },
    );
    return withSteers(deps, turn.job, result);
  } finally {
    reportActivity(deps, turn.job, null);
  }
}

/** A CLI reads what a human sent meanwhile with the result of its call. */
function withSteers(deps: ExecuteDeps, job: Job, result: CliResult): CliResult {
  const locale = workspaceLocale(deps.db, job.workspaceId);
  const steer = takeSteers(deps.db, { ...job, locale });
  return steer ? { ...result, text: `${result.text}\n\n${steer}` } : result;
}

async function dispatch(
  deps: ExecuteDeps,
  turn: CliTurn,
  call: CliToolCall,
): Promise<string> {
  if (call.toolName === "ask_user") return askUser(deps, turn, call.input);
  if (call.toolName === handoverToolName) {
    return handOver(deps, turn, call.input);
  }
  if (isLookup(call.toolName)) {
    const where = { deps, job: turn.job, offered: turn.mcp ?? [] };
    return runLookup(where, {
      toolCallId: call.callId,
      toolName: call.toolName,
      input: call.input,
    });
  }
  const locale = workspaceLocale(deps.db, turn.job.workspaceId);
  const agent = cardAgentOf(deps.db, turn.job, turn.header);
  if (isCardTool(call.toolName)) {
    const card = cardFromCall(call, agent);
    if (!card && call.toolName === "show_ui") {
      const shown = shownUi(call.input, agent.ui.checkUi);
      if (!("card" in shown)) return uiRefused(shown, locale);
    }
    if (!card && call.toolName === "propose_mcp_server") {
      const refusal = proposalRefusal(call.input, locale);
      if (refusal) return refusal;
    }
    if (!card && call.toolName === "propose_project") {
      const refusal = projectProposalRefusal(call.input, locale);
      if (refusal) return refusal;
    }
    if (!card) return translate(locale, "runs:model.cardRefusedBridge");
    if (turn.card) return secondCard(locale);
    turn.card = card;
    return translate(locale, "runs:model.cardShownFinishTurn");
  }
  return translate(locale, "runs:model.unknownTool", { name: call.toolName });
}
