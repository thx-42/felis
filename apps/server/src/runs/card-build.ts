import {
  type AgentAppearance,
  type Card,
  cardSchema,
  defaultLocale,
  randomAppearance,
} from "@felis/shared";
import { reportAppearance } from "../agents/chief-changes.ts";
import { changedLook } from "../agents/try-on.ts";
import { proposedMcp } from "../mcp/proposal.ts";
import { type AgentAction, authorize } from "../permissions/authorize.ts";
import { proposeWorkflowInputFor } from "../proactive/workflow-tools.ts";
import { proposedProject } from "../projects/project-proposal.ts";
import {
  buildAskInput,
  buildProposeAgentInput,
  buildProposeIdleReviewInput,
  buildProposeInput,
  buildProposeWorkspaceInput,
  buildShowHtmlInput,
  buildShowPlaceInput,
} from "./card-inputs.ts";
import { buildProposeGatewayInput } from "./gateway-card-input.ts";
import { buildProposeNetworkInput } from "./network-card-input.ts";
import { htmlScriptProblems } from "./show-html.ts";
import { shownUi } from "./show-ui.ts";
import type { UiPolicy } from "./ui-policy.ts";

const cardToolNames = [
  "ask_choices",
  "propose_profile",
  "propose_idle_review",
  "propose_agent",
  "propose_mcp_server",
  "show_ui",
  "show_html",
  "show_place",
  "propose_workspace",
  "propose_workflow",
  "propose_project",
  "propose_gateway",
  "propose_local_network",
] as const;
type CardToolName = (typeof cardToolNames)[number];

const actions: Record<CardToolName, AgentAction> = {
  ask_choices: "choices.ask",
  propose_profile: "profile.propose",
  propose_idle_review: "idle_review.propose",
  propose_agent: "agent.propose",
  propose_mcp_server: "mcp.propose",
  show_ui: "ui.show",
  show_html: "ui.show",
  show_place: "place.show",
  propose_workspace: "workspace.propose",
  propose_workflow: "workflow.propose",
  propose_project: "project.propose",
  propose_gateway: "gateway.propose",
  propose_local_network: "local_network.propose",
};

/** Tools whose call only becomes a card under the message. */
export function isCardTool(name: string): boolean {
  return cardToolNames.some((known) => known === name);
}

const askInput = buildAskInput(defaultLocale);
const proposeInput = buildProposeInput(defaultLocale);
const proposeIdleReviewInput = buildProposeIdleReviewInput(defaultLocale);
const proposeAgentInput = buildProposeAgentInput(defaultLocale);
const showHtmlInput = buildShowHtmlInput(defaultLocale);
const showPlaceInput = buildShowPlaceInput(defaultLocale);
const proposeWorkspaceInput = buildProposeWorkspaceInput(defaultLocale);
const proposeWorkflowInput = proposeWorkflowInputFor(defaultLocale);
const proposeGatewayInput = buildProposeGatewayInput(defaultLocale);
const proposeNetworkInput = buildProposeNetworkInput(defaultLocale);

/** The card of a tool whose input is the card itself; none if malformed. */
export function plainCard(
  name: string,
  input: unknown,
  appearance: AgentAppearance,
): Card | undefined {
  if (name === "propose_agent") {
    const parsed = proposeAgentInput.safeParse(input);
    if (!parsed.success) return undefined;
    const { appearance: look, ...card } = parsed.data;
    return cardSchema.parse({
      kind: "agent",
      ...card,
      // A proposal that draws no cat gets a random one, as a newborn would.
      appearance:
        look === undefined
          ? randomAppearance()
          : changedLook(reportAppearance(card.handle), look),
    });
  }
  if (name === "propose_workflow") {
    const parsed = proposeWorkflowInput.safeParse(input);
    return parsed.success ? { kind: "workflow", ...parsed.data } : undefined;
  }
  if (name === "propose_gateway") {
    const parsed = proposeGatewayInput.safeParse(input);
    return parsed.success ? { kind: "gateway", ...parsed.data } : undefined;
  }
  if (name === "propose_local_network") {
    const parsed = proposeNetworkInput.safeParse(input);
    return parsed.success
      ? { kind: "local_network", ...parsed.data }
      : undefined;
  }
  if (name === "show_html") {
    const parsed = showHtmlInput.safeParse(input);
    // A script that cannot run goes back to the model instead of showing.
    if (!parsed.success) return undefined;
    if (htmlScriptProblems(parsed.data.html, defaultLocale).length > 0) {
      return undefined;
    }
    return { kind: "html", ...parsed.data };
  }
  if (name === "show_place") {
    const parsed = showPlaceInput.safeParse(input);
    return parsed.success ? { kind: "place", ...parsed.data } : undefined;
  }
  if (name === "propose_workspace") {
    const parsed = proposeWorkspaceInput.safeParse(input);
    return parsed.success ? { kind: "workspace", ...parsed.data } : undefined;
  }
  if (name === "propose_idle_review") {
    const parsed = proposeIdleReviewInput.safeParse(input);
    return parsed.success
      ? cardSchema.parse({
          kind: "idle_review",
          ...parsed.data,
          applied: false,
        })
      : undefined;
  }
  if (name === "ask_choices") {
    const parsed = askInput.safeParse(input);
    return parsed.success
      ? cardSchema.parse({ kind: "choices", ...parsed.data })
      : undefined;
  }
  const parsed = proposeInput.safeParse(input);
  if (!parsed.success) return undefined;
  return cardSchema.parse({
    kind: "profile",
    ...parsed.data,
    appearance: changedLook(appearance, parsed.data.appearance),
    applied: false,
  });
}

/** Who draws the card, and what its space allows; everything, checked, by default. */
export type CardAgent = {
  memberId: string;
  appearance: AgentAppearance;
  ui?: UiPolicy | undefined;
};

/**
 * Turns a tool call into the card to show, once authorized. Returns undefined
 * when the call is unknown, refused or malformed.
 */
export function cardFromCall(
  call: { toolName: string; input: unknown },
  agent: CardAgent,
): Card | undefined {
  const name = cardToolNames.find((known) => known === call.toolName);
  if (!name) return undefined;
  const verdict = authorize({
    actorMemberId: agent.memberId,
    action: actions[name],
    targetMemberId: agent.memberId,
  });
  if (verdict !== "allow") return undefined;
  if (name === "show_html" && agent.ui?.freePages === false) return undefined;
  if (name === "show_ui") {
    const shown = shownUi(call.input, agent.ui?.checkUi);
    return "card" in shown ? shown.card : undefined;
  }
  const proposed =
    (name === "propose_mcp_server" && proposedMcp(call.input, defaultLocale)) ||
    (name === "propose_project" && proposedProject(call.input, defaultLocale));
  if (proposed) return "card" in proposed ? proposed.card : undefined;
  return plainCard(name, call.input, agent.appearance);
}
