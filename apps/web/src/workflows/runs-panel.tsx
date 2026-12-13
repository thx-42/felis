import type {
  WorkflowGraph,
  WorkflowNode,
  WorkflowRunView,
} from "@felis/shared";
import type { KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { cn } from "../lib/cn.ts";
import { CloseIcon } from "../ui/close-icon.tsx";
import { cellOf, type RunCell, timeLabel } from "./run-cells.ts";

export const RUNS_PANEL_ID = "workflow-runs";

type RunStatus = WorkflowRunView["status"];
type StepStatus = NonNullable<RunCell["status"]>;

function runStatusClass(status: RunStatus): string {
  switch (status) {
    case "running":
      return "text-accent";
    case "done":
      return "text-ok";
    case "failed":
      return "text-danger";
    case "silent":
      return "text-ink-3";
    case "interrupted":
    case "waiting":
      return "text-warn";
  }
}

function runDotClass(status: RunStatus): string {
  switch (status) {
    case "running":
      return "dot busy";
    case "done":
      return "dot";
    case "failed":
      return "dot err";
    case "silent":
      return "dot off";
    case "interrupted":
    case "waiting":
      return "dot warn";
  }
}

function stepStatusClass(status: StepStatus | null): string {
  switch (status) {
    case "done":
      return "text-ok";
    case "running":
      return "text-accent";
    case "failed":
      return "text-danger";
    case "skipped":
      return "text-ink-3";
    case null:
      return "text-ink-3";
  }
}

function activated(
  event: KeyboardEvent<HTMLTableRowElement>,
  select: () => void,
): void {
  if (event.key !== "Enter" && event.key !== " ") return;
  event.preventDefault();
  select();
}

function RunCellView({
  run,
  node,
}: {
  run: WorkflowRunView;
  node: WorkflowNode;
}) {
  const { t } = useTranslation("workflows");
  const cell = cellOf(run, node.id);
  return (
    <td className="min-w-32 px-2 py-1 align-top">
      {cell.status === null ? null : (
        <span
          className={cn(
            "block text-xs font-semibold",
            stepStatusClass(cell.status),
          )}
        >
          {t(`states.${cell.status}`)}
        </span>
      )}
      {cell.excerpt === "" ? null : (
        <span className="block text-xs text-ink-3">{cell.excerpt}</span>
      )}
    </td>
  );
}

function RunRow({
  run,
  nodes,
  selected,
  onSelect,
}: {
  run: WorkflowRunView;
  nodes: readonly WorkflowNode[];
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const { t } = useTranslation("workflows");
  const select = () => onSelect(run.id);
  return (
    <tr
      tabIndex={0}
      onClick={select}
      onKeyDown={(event) => activated(event, select)}
      className={cn(
        "cursor-pointer border-b border-line last:border-0 hover:bg-hover focus-visible:outline-2 focus-visible:outline-accent",
        selected && "bg-hover",
      )}
    >
      <th
        scope="row"
        className="px-2 py-1 text-left align-top font-normal whitespace-nowrap"
      >
        <span className="num block font-mono text-xs">
          {timeLabel(run.startedAt, currentLocale())}
        </span>
        <span
          className={cn(
            "flex items-center gap-1.5 text-xs",
            runStatusClass(run.status),
          )}
        >
          <span aria-hidden="true" className={runDotClass(run.status)} />
          {t(`runStatus.${run.status}`)}
        </span>
      </th>
      {nodes.map((node) => (
        <RunCellView key={node.id} run={run} node={node} />
      ))}
    </tr>
  );
}

function RunsTable({
  graph,
  runs,
  selectedRunId,
  onSelect,
}: {
  graph: WorkflowGraph;
  runs: readonly WorkflowRunView[];
  selectedRunId: string | undefined;
  onSelect: (id: string) => void;
}) {
  const { t } = useTranslation("workflows");
  return (
    <div className="mt-1 max-h-56 overflow-auto">
      <table className="w-full border-collapse text-left text-sm">
        <thead>
          <tr>
            <th
              scope="col"
              className="px-2 py-1 text-xs font-semibold text-ink-3"
            >
              {t("runs.time")}
            </th>
            {graph.nodes.map((node) => (
              <th
                key={node.id}
                scope="col"
                className="px-2 py-1 text-xs font-semibold text-ink-3"
              >
                {node.label ?? t(`titles.${node.type}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {runs.map((run) => (
            <RunRow
              key={run.id}
              run={run}
              nodes={graph.nodes}
              selected={run.id === selectedRunId}
              onSelect={onSelect}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The last runs, floating over the bottom of the canvas. */
export function RunsPanel({
  graph,
  runs,
  selectedRunId,
  onSelect,
  onClose,
}: {
  graph: WorkflowGraph;
  runs: readonly WorkflowRunView[];
  selectedRunId: string | undefined;
  onSelect: (id: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("workflows");
  return (
    <section
      id={RUNS_PANEL_ID}
      aria-label={t("runs.title")}
      className="pop absolute inset-x-3 bottom-3 z-[7] px-3 py-2"
    >
      <header className="flex items-center justify-between">
        <h2 className="h2 text-sm">{t("runs.title")}</h2>
        <button
          type="button"
          className="icon-btn"
          aria-label={t("runs.close")}
          onClick={onClose}
        >
          <CloseIcon />
        </button>
      </header>
      {runs.length === 0 ? (
        <p className="py-2 text-xs text-ink-3">{t("runs.empty")}</p>
      ) : (
        <RunsTable
          graph={graph}
          runs={runs}
          selectedRunId={selectedRunId}
          onSelect={onSelect}
        />
      )}
    </section>
  );
}
