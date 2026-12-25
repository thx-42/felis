import type { ToolCall, ToolCallStatus } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useAgentTalks } from "../agent-talks/queries.ts";
import { Icon } from "../kit/icon.tsx";
import { useWorkspaceId } from "./mentions.tsx";
import { ToolArguments } from "./tool-arguments.tsx";
import type { Action } from "./tool-items.tsx";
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
    <details className="m-dids">
      <summary className="m-did">
        <ToolStatus status={call.status} />
        <ToolTitle view={view} />
        <Icon name="go" />
      </summary>
      <div className="m-steps">
        {view.talksWith ? (
          <TalkOpener
            handle={view.talksWith}
            {...(from === undefined ? {} : { from })}
          />
        ) : null}
        <ToolArguments call={call} />
        {steps.length === 0 ? null : (
          <div className="m-in">
            {steps.map((step) => (
              <ToolLine key={step.id} call={step} />
            ))}
          </div>
        )}
        <span>
          {t("tool.result")}
          {call.exitCode !== null && call.exitCode !== 0
            ? ` · ${t("tool.exitCode", { code: call.exitCode })}`
            : ""}
        </span>
        <pre className="m-out">
          {call.output === null
            ? t(`tool.status.${call.status}.label`)
            : readable(call.output)}
        </pre>
      </div>
    </details>
  );
}

/** The state that matters most among several actions. */
const order: ToolCallStatus[] = ["pending", "running", "error", "denied"];

/** Several actions in a row: one line, opened to see each. */
export function ToolGroup({ actions }: { actions: readonly Action[] }) {
  const { t } = useTranslation("chat");
  const calls = actions.map((action) => action.call);
  const status =
    order.find((one) => calls.some((call) => call.status === one)) ?? "done";
  // While one runs, the line says which.
  const busy = calls.find((call) => call.status === "running");
  return (
    <details className="m-dids">
      <summary className="m-did">
        <ToolStatus status={status} />
        {busy === undefined ? (
          <span>{t("tool.many", { count: calls.length })}</span>
        ) : (
          <ToolTitle view={toolView(busy)} />
        )}
        <Icon name="go" />
      </summary>
      <div className="m-steps">
        {actions.map(({ call, steps, run }) => (
          <ToolLine
            key={call.id}
            call={call}
            steps={steps}
            from={run?.agentMemberId}
          />
        ))}
      </div>
    </details>
  );
}
