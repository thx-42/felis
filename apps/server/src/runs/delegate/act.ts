import { isScreenToolName } from "@felis/shared";
import { seatFileFor } from "../../agents/personal-guard.ts";
import { translate } from "../../i18n/i18n.ts";
import { actOnCall } from "../actions.ts";
import { isComputerTool } from "../computer-tools.ts";
import { pauseRun } from "../pause.ts";
import { callOf } from "../tool-calls.ts";
import type { SubAgent } from "./types.ts";

/**
 * Runs one call of a sub-agent. It has its parent's computer tools and powers,
 * read again at each call so that "full access" applies at once. A call that
 * needs a human keeps the delegation open until it is decided.
 */
export function subActor(
  sub: Omit<SubAgent, "act">,
  delegationId: string,
): SubAgent["act"] {
  const { deps, job, signal, locale } = sub;
  return async (call) => {
    signal.throwIfAborted();
    const unknown = translate(locale, "runs:model.unknownTool", {
      name: call.toolName,
    });
    if (!isComputerTool(call.toolName) || isScreenToolName(call.toolName)) {
      return { text: unknown };
    }
    const { header } = await seatFileFor(deps.db, job);
    const row = await actOnCall(
      deps,
      job,
      header,
      {
        // Models reuse ids: the delegation keeps them apart from its parent's.
        toolCallId: `${delegationId}:${call.callId}`,
        toolName: call.toolName,
        input: call.input,
      },
      { signal, parentId: delegationId },
    );
    if (!row) return { text: unknown };
    while (callOf(deps.db, row.id)?.status === "pending") {
      pauseRun(deps.db, job);
      deps.notify(job.workspaceId);
      await deps.wakeups.wait(job.runId, signal);
    }
    const text = callOf(deps.db, row.id)?.resultText;
    deps.mcp?.takeImages(row.id);
    return { text: text ?? translate(locale, "runs:model.noResult") };
  };
}
