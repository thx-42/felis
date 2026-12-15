import type {
  WorkflowDetail,
  WorkflowRunView,
  WorkflowSummary,
} from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { cn } from "../lib/cn.ts";
import { useOnce } from "../lib/use-once.ts";
import { errorText } from "../settings/errors.ts";
import { Badge } from "../ui/badge.tsx";
import { Button } from "../ui/button.tsx";
import { NewWorkflowButton } from "./new-workflow.tsx";
import {
  useLaunchWorkflow,
  useSaveWorkflow,
  useSavingWorkflow,
} from "./queries.ts";
import { timeLabel } from "./run-cells.ts";
import { RUNS_PANEL_ID } from "./runs-panel.tsx";

type LastRun = Pick<WorkflowRunView, "startedAt" | "status">;

function WorkflowTab({
  workspaceId,
  workflow,
  current,
}: {
  workspaceId: string;
  workflow: WorkflowSummary;
  current: boolean;
}) {
  return (
    <Link
      to="/w/$workspaceId/workflows"
      params={{ workspaceId }}
      search={{ id: workflow.id }}
      aria-current={current ? "page" : undefined}
      className={cn(
        "row min-h-0 whitespace-nowrap px-3 py-1.5 text-sm no-underline",
        current && "on font-semibold",
      )}
    >
      <span
        aria-hidden="true"
        className={cn("dot", !workflow.active && "off")}
      />
      {workflow.name}
    </Link>
  );
}

/** The thin bar over the canvas: tabs, runs, launch and the on/off switch. */
export function WorkflowBar({
  workspaceId,
  workflows,
  selectedId,
  workflow,
  lastRun,
  runsOpen,
  onToggleRuns,
}: {
  workspaceId: string;
  workflows: readonly WorkflowSummary[];
  selectedId: string;
  workflow: WorkflowDetail | undefined;
  lastRun: LastRun | null | undefined;
  runsOpen: boolean;
  onToggleRuns: () => void;
}) {
  const { t } = useTranslation("workflows");
  const once = useOnce();
  const launch = useLaunchWorkflow(workspaceId, selectedId);
  const save = useSaveWorkflow(workspaceId, selectedId);
  // The editor's save and this switch must not race on the same workflow.
  const saving = useSavingWorkflow(workspaceId, selectedId);
  const error = launch.error ?? save.error;

  function toggleActive(): void {
    if (workflow === undefined) return;
    save.mutate({
      name: workflow.name,
      description: workflow.description,
      graph: workflow.graph,
      active: !workflow.active,
      baseUpdatedAt: workflow.updatedAt,
    });
  }

  return (
    <header className="flex flex-none flex-wrap items-center justify-between gap-3 border-b border-line bg-bg px-5 py-3">
      <nav
        aria-label={t("bar.label")}
        className="flex min-w-0 items-center gap-1 overflow-x-auto"
      >
        {workflows.map((entry) => (
          <WorkflowTab
            key={entry.id}
            workspaceId={workspaceId}
            workflow={entry}
            current={entry.id === selectedId}
          />
        ))}
      </nav>
      <div className="mr-auto">
        <NewWorkflowButton workspaceId={workspaceId} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          aria-expanded={runsOpen}
          aria-controls={RUNS_PANEL_ID}
          onClick={onToggleRuns}
        >
          {t("bar.runs")}
          {lastRun === null || lastRun === undefined ? null : (
            <Badge>
              {timeLabel(lastRun.startedAt, currentLocale())} ·{" "}
              {t(`runStatus.${lastRun.status}`)}
            </Badge>
          )}
        </Button>
        <Button
          onClick={() => once(() => launch.mutate())}
          disabled={workflow === undefined || launch.isPending}
          size="sm"
        >
          {launch.isPending ? t("bar.launching") : t("bar.launch")}
        </Button>
        <label className="label flex items-center gap-2">
          <input
            type="checkbox"
            role="switch"
            className="accent-accent"
            aria-checked={workflow?.active ?? false}
            checked={workflow?.active ?? false}
            disabled={workflow === undefined || saving}
            onChange={toggleActive}
          />
          {t("bar.active")}
        </label>
        {error === null ? null : (
          <p role="alert" className="text-xs text-danger">
            {errorText(error)}
          </p>
        )}
      </div>
    </header>
  );
}
