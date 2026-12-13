import type { AgentHeader, Locale } from "@felis/shared";
import { homeOf } from "../agents/seat.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import type { McpUnreachable } from "../mcp/agent-access.ts";
import type { McpAnswer, McpConfirmation } from "../mcp/confirmation.ts";
import type { McpCallResult } from "../mcp/results.ts";
import { agentItemValue } from "../safe/agent-items.ts";
import { withSecrets } from "../secrets/secret-refs.ts";
import type { ToolOutcome } from "./computer-tools.ts";
import type { ExecuteDeps, Job } from "./execute.ts";
import { mcpCallVerdict, resolveMcpCall } from "./mcp-catalog.ts";

const forModelLimit = 30_000;
const shownLimit = 8000;

function cut(text: string, limit: number, note: string): string {
  return text.length > limit ? `${text.slice(0, limit)}\n${note}` : text;
}

function outcomeOf(result: McpCallResult, locale: Locale): ToolOutcome {
  const images = result.images.length
    ? translate(locale, "runs:tools.images", { count: result.images.length })
    : "";
  const text = [result.text, images].filter(Boolean).join("\n");
  const note = translate(locale, "runs:tools.outputCut");
  return {
    forModel: cut(text, forModelLimit, note),
    display: cut(text, shownLimit, translate(locale, "runs:tools.truncated")),
    exitCode: null,
    failed: result.isError,
  };
}

export type McpOutcome = ToolOutcome & {
  images: McpCallResult["images"];
  /** The server waits for a human: there is no result yet. */
  confirmation: McpConfirmation | undefined;
};

/** Calls a server's tool for a recorded, allowed call. */
export async function runMcpTool(
  deps: ExecuteDeps,
  job: Job,
  input: {
    header: AgentHeader;
    call: { toolName: string; input: unknown; answer?: McpAnswer | undefined };
    locale: Locale;
  },
): Promise<McpOutcome> {
  const workspaceId = homeOf(deps.db, job.agentMemberId);
  const agent = { ...job, workspaceId, header: input.header };
  const resolved = resolveMcpCall(deps.db, agent, input.call);
  // The grant may have been taken back while a human was deciding.
  const refused =
    resolved &&
    mcpCallVerdict(resolved.found, { ...agent, planning: false }) === "deny";
  if (!deps.mcp || !resolved || refused) {
    throw new AppError("MCP_TOOL_GONE", "mcp:errors.toolGone", {
      params: { name: input.call.toolName },
    });
  }
  const { found, args } = resolved;
  // Logins are filled in only now, once the guard let the call through.
  const crypto = { db: deps.db, crypto: deps.vault };
  const filled = withSecrets(args, (ref) => agentItemValue(crypto, job, ref));
  const result = await deps.mcp.call(agent, {
    server: found.server,
    tool: found.tool.name,
    args: filled as typeof args,
    answer: input.call.answer,
  });
  return {
    ...outcomeOf(result, input.locale),
    images: result.images,
    confirmation: result.confirmation,
  };
}

/** Told to the model, so it does not look for tools that are missing. */
export function unreachableNote(
  failures: McpUnreachable[],
  locale: Locale,
): string | undefined {
  if (failures.length === 0) return undefined;
  return translate(locale, "runs:prompt.mcpUnreachable", {
    servers: failures.map((failure) => failure.title).join(", "),
  });
}
