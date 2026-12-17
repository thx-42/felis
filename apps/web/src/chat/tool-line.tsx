import type { ToolCall } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useAgentTalks } from "../agent-talks/queries.ts";
import { useWorkspaceId } from "./mentions.tsx";
import { ToolArguments } from "./tool-arguments.tsx";
import { ToolStatus } from "./tool-status.tsx";
import { ToolTitle } from "./tool-title.tsx";
import { toolView } from "./tool-view.ts";

/** A result that is JSON reads better indented. */
function readable(output: string): string {
  if (!/^\s*[[{]/.test(output)) return output;
  try {
    return JSON.stringify(JSON.parse(output), null, 2);
  } catch {
    // Not JSON after all (or cut short): it is shown as it came.
    return output;
  }
}

/** Opens the exchange between the caller and the agent it writes to. */
function TalkOpener({ handle, from }: { handle: string; from?: string }) {
  const { t } = useTranslation("chat");
  const workspaceId = useWorkspaceId();
  const talks = useAgentTalks(workspaceId ?? "", workspaceId !== undefined);
  const list = talks.data?.talks.filter((talk) =>
    talk.agents.some((agent) => agent.handle === handle),
  );
  const found =
    list?.find((talk) => talk.agents.some((a) => a.memberId === from)) ??
    (list?.length === 1 ? list[0] : undefined);
  if (!found || !workspaceId) return null;
  return (
    <Link
      to="/w/$workspaceId/agent-talks"
      params={{ workspaceId }}
      search={{ thread: found.threadId }}
      className="text-[13px] font-medium text-accent"
    >
      {t("tool.openTalk")}
    </Link>
  );
}

/**
 * One action of the agent, in a line; unfolded to see what it did. A
 * delegation unfolds on its sub-agent's own actions, then its report.
 */
export function ToolLine({
  call,
  steps = [],
  from,
}: {
  call: ToolCall;
  steps?: readonly ToolCall[];
  /** The member whose call it is. */
  from?: string | undefined;
}) {
  const { t } = useTranslation("chat");
  const view = toolView(call);
  return (
    <details className="max-w-2xl">
      <summary className="-ml-2 flex min-h-7 cursor-pointer list-none items-center gap-2 rounded-sm px-2 py-0.5 text-[13px] text-ink-3 hover:bg-hover hover:text-ink-2">
        <ToolStatus status={call.status} />
        <span aria-hidden="true" className="text-ink-3">
          ·
        </span>
        <ToolTitle view={view} />
      </summary>
      <div className="mt-1 flex flex-col gap-2 rounded-md border border-line bg-surface p-3 text-[13px]">
        {view.talksWith ? (
          <TalkOpener
            handle={view.talksWith}
            {...(from === undefined ? {} : { from })}
          />
        ) : null}
        <ToolArguments call={call} />
        {steps.length === 0 ? null : (
          <div className="flex flex-col gap-1 pl-3">
            {steps.map((step) => (
              <ToolLine key={step.id} call={step} />
            ))}
          </div>
        )}
        <p className="text-xs font-medium text-ink-3">
          {t("tool.result")}
          {call.exitCode !== null && call.exitCode !== 0
            ? ` · ${t("tool.exitCode", { code: call.exitCode })}`
            : ""}
        </p>
        <pre className="mono max-h-80 overflow-auto rounded-[10px] border border-line bg-raised px-3.5 py-3 text-xs leading-relaxed whitespace-pre-wrap break-words text-ink-2">
          {call.output === null
            ? t(`tool.status.${call.status}.label`)
            : readable(call.output)}
        </pre>
      </div>
    </details>
  );
}
