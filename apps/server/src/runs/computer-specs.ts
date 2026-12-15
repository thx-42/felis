import {
  computerToolNames,
  isScreenToolName,
  type Locale,
} from "@felis/shared";
import { perLocale } from "../i18n/i18n.ts";
import {
  computerToolDescriptionsFor,
  computerToolInputsFor,
} from "./computer-tools.ts";
import type { ToolSpec } from "./tools.ts";

function buildSpecs(locale: Locale): Record<string, ToolSpec> {
  const descriptions = computerToolDescriptionsFor(locale);
  const inputs = computerToolInputsFor(locale);
  return Object.fromEntries(
    computerToolNames.map((name) => [
      name,
      { description: descriptions[name], inputSchema: inputs[name] },
    ]),
  );
}

const specsByLocale = perLocale(buildSpecs);

/** Every tool of the agent's computer, its screen's included. */
export function allComputerSpecs(locale: Locale): Record<string, ToolSpec> {
  return specsByLocale[locale];
}

/**
 * All a temporary sub-agent gets: its computer's tools but the screen's, whose
 * pictures its loop does not carry.
 */
export function computerSpecs(locale: Locale): Record<string, ToolSpec> {
  return Object.fromEntries(
    Object.entries(specsByLocale[locale]).filter(
      ([name]) => !isScreenToolName(name),
    ),
  );
}
