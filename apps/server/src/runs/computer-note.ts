import type { AgentHeader, Locale } from "@felis/shared";
import { translate } from "../i18n/i18n.ts";
import { browserServer } from "../mcp/grants.ts";
import type { McpRunTool } from "./mcp-catalog.ts";
import { isBrowser } from "./mcp-specs.ts";

/**
 * What its computer is, for a model. Without it, an agent told to use its
 * computer ran commands, which answers but shows nothing on the screen.
 */
export function computerNote(
  header: AgentHeader,
  { online, offered }: { online: boolean; offered: readonly McpRunTool[] },
  locale: Locale,
): string | undefined {
  if (header.computer !== true || !online) return undefined;
  if (offered.some(isBrowser)) return translate(locale, "runs:prompt.computer");
  const granted = header.mcp?.some(({ server }) => server === browserServer);
  // Granted but missing: the note on unreachable servers says it.
  return granted
    ? undefined
    : translate(locale, "runs:prompt.computerNoBrowser");
}
