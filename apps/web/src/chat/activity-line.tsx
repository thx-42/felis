import {
  isMcpToolName,
  isScreenToolName,
  type Run,
  type SidebarMember,
} from "@felis/shared";
import { useTranslation } from "react-i18next";
import { CatAvatar } from "../avatar/cat-avatar.tsx";
import { useRunMood } from "../avatar/run-mood.ts";
import { i18n } from "../i18n/i18n.ts";
import { Button } from "../ui/button.tsx";
import { PixLoader } from "../ui/pix-loader.tsx";
import { humanize, toolView } from "./tool-view.ts";
import { useWaitingForComputer } from "./waiting-computer.ts";

export type ActiveAgent = {
  name: string;
  /** "writing", the tool being used, or null when thinking. */
  doing: string | null;
  /** The agent is queued for a computer instead of working. */
  waitingForComputer?: boolean;
};

function phrase(agent: ActiveAgent): string {
  if (agent.waitingForComputer === true) {
    return i18n.t("chat:activity.waitingComputer");
  }
  const doing = agent.doing;
  if (doing === null) return i18n.t("chat:activity.thinking");
  if (isMcpToolName(doing)) {
    const { name, provider } = toolView({ toolName: doing, summary: "" });
    return i18n.t("chat:activity.mcpTool", {
      tool: `${provider?.title} · ${name}`,
    });
  }
  if (isScreenToolName(doing)) return i18n.t("chat:activity.screen");
  switch (doing) {
    case "bash":
      return i18n.t("chat:activity.bash");
    case "read_file":
      return i18n.t("chat:activity.readFile");
    case "write_file":
      return i18n.t("chat:activity.writeFile");
    case "edit_file":
      return i18n.t("chat:activity.editFile");
    case "python":
      return i18n.t("chat:activity.python");
    case "lsp":
      return i18n.t("chat:activity.lsp");
    case "delegate_task":
      return i18n.t("chat:activity.delegate");
    case "use_skill":
    case "list_skills":
      return i18n.t("chat:activity.skill");
    case "find_tools":
      return i18n.t("chat:activity.findTools");
    case "propose_mcp_server":
      return i18n.t("chat:activity.proposeMcp");
    case "writing":
      return i18n.t("chat:activity.writing");
    case "show_ui":
      return i18n.t("chat:activity.showUi");
    case "show_html":
      return i18n.t("chat:activity.showHtml");
    case "ask_user":
      return i18n.t("chat:activity.askUser");
    case "ask_choices":
      return i18n.t("chat:activity.askChoices");
    case "propose_profile":
      return i18n.t("chat:activity.proposeProfile");
    case "propose_idle_review":
      return i18n.t("chat:activity.proposeIdleReview");
    case "list_recent_sessions":
    case "read_thread":
      return i18n.t("chat:activity.reviewingSessions");
    case "resume_thread":
      return i18n.t("chat:activity.resumingThread");
    default:
      return i18n.t("chat:activity.otherTool", { tool: humanize(doing) });
  }
}

/** Human sentence shown above the composer while agents work. */
export function activityText(agents: readonly ActiveAgent[]): string {
  const [first, second] = agents;
  if (first === undefined) return "";
  if (agents.length >= 3 && second !== undefined) {
    return i18n.t("chat:activity.others", {
      count: agents.length - 2,
      first: first.name,
      second: second.name,
    });
  }
  const parts = agents.map((agent) => `${agent.name} ${phrase(agent)}`);
  return i18n.t("chat:activity.line", { parts: parts.join(" · ") });
}

/** An extension of the input: same width, its top corners, joined to its border. */
const strip =
  "-mb-1 flex items-center gap-2.5 rounded-t-lg border border-b-0 border-line-2 bg-raised px-3 py-1.5 text-[13px]";

function nameOf(member: SidebarMember | undefined, fallback: string): string {
  return member?.displayName ?? fallback;
}

/** A task paused until the human allows an action or answers. */
function WaitingLine({
  runs,
  members,
  onCancel,
}: {
  runs: readonly Run[];
  members: readonly SidebarMember[];
  onCancel: (runId: string) => Promise<void>;
}) {
  const { t } = useTranslation("chat");
  const unknownAgent = t("activity.unknownAgent");
  const names = runs.map((run) =>
    nameOf(
      members.find((member) => member.id === run.agentMemberId),
      unknownAgent,
    ),
  );
  return (
    <div data-strip className={`${strip} text-warn`}>
      <span className="min-w-0 flex-1">
        {t("activity.waiting", {
          count: runs.length,
          names: names.join(", "),
        })}
      </span>
      <Button
        variant="ghost"
        size="sm"
        className="flex-none text-danger"
        onClick={() => {
          for (const run of runs) void onCancel(run.id);
        }}
      >
        {t("activity.stopTask")}
      </Button>
    </div>
  );
}

function RunCat({
  run,
  member,
}: {
  run: Run;
  member: SidebarMember | undefined;
}) {
  const mood = useRunMood(run);
  return (
    <CatAvatar
      seed={member?.handle ?? run.agentMemberId}
      kind="agent"
      size={16}
      writing={run.doing === "writing"}
      mood={mood}
      appearance={member?.appearance}
    />
  );
}

export function ActivityLine({
  approvalRunId,
  runs,
  members,
  onCancel,
}: {
  approvalRunId?: string | undefined;
  runs: readonly Run[];
  members: readonly SidebarMember[];
  onCancel: (runId: string) => Promise<void>;
}) {
  const { t } = useTranslation("chat");
  const active = runs.filter((run) => run.status === "running");
  const waiting = runs.filter((run) => run.status === "waiting");
  const byId = new Map(members.map((member) => [member.id, member]));
  const agentIds = [
    ...new Set(
      active.flatMap((run) => {
        const agentId = byId.get(run.agentMemberId)?.agentId;
        return agentId === undefined ? [] : [agentId];
      }),
    ),
  ];
  const waitingComputers = useWaitingForComputer(agentIds);
  if (
    !active.length &&
    waiting.length === 1 &&
    approvalRunId &&
    waiting[0]?.id === approvalRunId
  ) {
    return (
      <Button
        variant="ghost"
        size="sm"
        className="self-end text-danger"
        onClick={() => void onCancel(approvalRunId)}
      >
        {t("activity.stopTask")}
      </Button>
    );
  }
  if (active.length === 0) {
    return waiting.length === 0 ? null : (
      <WaitingLine runs={waiting} members={members} onCancel={onCancel} />
    );
  }

  const agents: ActiveAgent[] = active.map((run) => {
    const member = byId.get(run.agentMemberId);
    const agentId = member?.agentId;
    const waitingForComputer =
      agentId !== undefined && waitingComputers.has(agentId);
    return {
      name: nameOf(member, t("activity.unknownAgent")),
      doing: run.doing ?? null,
      ...(waitingForComputer ? { waitingForComputer: true } : {}),
    };
  });

  return (
    <div data-strip className={strip}>
      <PixLoader />
      <span className="flex flex-none -space-x-1" aria-hidden="true">
        {active.map((run) => (
          <RunCat key={run.id} run={run} member={byId.get(run.agentMemberId)} />
        ))}
      </span>
      <span className="shimmer min-w-0 flex-1 font-medium">
        {activityText(agents)}
      </span>
      <Button
        variant="ghost"
        size="sm"
        className="flex-none text-danger"
        onClick={() => {
          for (const run of active) void onCancel(run.id);
        }}
      >
        {t("activity.stop")}
      </Button>
    </div>
  );
}
