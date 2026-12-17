import {
  type AgentAppearance,
  type Card,
  cardSchema,
  defaultLocale,
  randomAppearance,
} from "@felis/shared";
import { reportAppearance } from "../agents/chief-changes.ts";
import { changedLook } from "../agents/try-on.ts";
import { proposeWorkflowInputFor } from "../proactive/workflow-tools.ts";
import {
  buildAskInput,
  buildProposeAgentInput,
  buildProposeInput,
  buildProposeWorkspaceInput,
  buildShowHtmlInput,
  buildShowPlaceInput,
} from "./card-inputs.ts";

const askInput = buildAskInput(defaultLocale);
const proposeInput = buildProposeInput(defaultLocale);
const proposeAgentInput = buildProposeAgentInput(defaultLocale);
const showHtmlInput = buildShowHtmlInput(defaultLocale);
const showPlaceInput = buildShowPlaceInput(defaultLocale);
const proposeWorkspaceInput = buildProposeWorkspaceInput(defaultLocale);
const proposeWorkflowInput = proposeWorkflowInputFor(defaultLocale);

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
  if (name === "show_html") {
    const parsed = showHtmlInput.safeParse(input);
    return parsed.success ? { kind: "html", ...parsed.data } : undefined;
  }
  if (name === "show_place") {
    const parsed = showPlaceInput.safeParse(input);
    return parsed.success ? { kind: "place", ...parsed.data } : undefined;
  }
  if (name === "propose_workspace") {
    const parsed = proposeWorkspaceInput.safeParse(input);
    return parsed.success ? { kind: "workspace", ...parsed.data } : undefined;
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
