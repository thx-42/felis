import type {
  WorkflowGraph,
  WorkflowNode,
  WorkflowRunView,
} from "@felis/shared";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { Sheet } from "../kit/sheet.tsx";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { useWorkflow, useWorkflowRuns } from "./queries.ts";
import { excerptOf, timeLabel } from "./run-cells.ts";
import { runDay, runDetails } from "./run-labels.ts";
import { RunPill } from "./run-pill.tsx";

type Step = WorkflowRunView["steps"][number];

function RunStep({
  step,
  node,
}: {
  step: Step;
  node: WorkflowNode | undefined;
}) {
  const { t } = useTranslation("workflows");
  const excerpt = excerptOf(step);
  return (
    <div className={cn("wf-run-step", step.status)}>
      <i aria-hidden="true" />
      <span>
        <b>{node ? (node.label ?? t(`titles.${node.type}`)) : step.nodeId}</b>
        {excerpt === "" ? null : ` · ${excerpt}`}
      </span>
    </div>
  );
}

function RunHeadContent({
  run,
  locale,
}: {
  run: WorkflowRunView;
  locale: string;
}) {
  const { t } = useTranslation("workflows");
  return (
    <>
      <span className="m-gr">
        <b>{timeLabel(run.startedAt, locale)}</b>
        <p>{runDetails(run, t)}</p>
      </span>
      <RunPill status={run.status} />
    </>
  );
}

function RunCard({
  run,
  graph,
  selected,
  onSelect,
}: {
  run: WorkflowRunView;
  graph: WorkflowGraph | undefined;
  selected: boolean;
  onSelect: ((id: string) => void) | undefined;
}) {
  const { t } = useTranslation("workflows");
  const locale = currentLocale();
  const setOn = () => onSelect?.(run.id);
  return (
    <article className={cn("m-pan wf-run", selected && "wf-run-on")}>
      {onSelect === undefined ? (
        <div className="wf-run-head">
          <RunHeadContent run={run} locale={locale} />
        </div>
      ) : (
        <button type="button" className="wf-run-head" onClick={setOn}>
          <RunHeadContent run={run} locale={locale} />
        </button>
      )}
      {run.error === null ? null : (
        <p role="alert" className="wf-run-error">
          {run.error}
        </p>
      )}
      {run.steps.length === 0 ? (
        <p className="wf-run-empty">{t("runs.noSteps")}</p>
      ) : (
        <div className="wf-run-steps">
          {run.steps.map((step) => (
            <RunStep
              key={step.nodeId}
              step={step}
              node={graph?.nodes.find((node) => node.id === step.nodeId)}
            />
          ))}
        </div>
      )}
    </article>
  );
}

function RunGroups({
  graph,
  runs,
  selectedRunId,
  onSelect,
}: {
  graph: WorkflowGraph | undefined;
  runs: readonly WorkflowRunView[];
  selectedRunId: string | undefined;
  onSelect: ((id: string) => void) | undefined;
}) {
  const { t } = useTranslation("workflows");
  const locale = currentLocale();
  const groups: { day: string; runs: WorkflowRunView[] }[] = [];
  for (const run of runs) {
    const day = runDay(run.startedAt, locale, t);
    const group = groups.find((entry) => entry.day === day);
    if (group === undefined) groups.push({ day, runs: [run] });
    else group.runs.push(run);
  }
  return (
    <>
      {groups.map((group) => (
        <section key={group.day}>
          <h3 className="m-sub">{group.day}</h3>
          {group.runs.map((run) => (
            <RunCard
              key={run.id}
              run={run}
              graph={graph}
              selected={run.id === selectedRunId}
              onSelect={onSelect}
            />
          ))}
        </section>
      ))}
    </>
  );
}

/** The runs of one automation: what succeeded, what failed and why. */
export function PassagesSheet({
  workspaceId,
  workflowId,
  selectedRunId,
  onSelect,
  onClose,
}: {
  workspaceId: string;
  workflowId: string;
  selectedRunId?: string | undefined;
  onSelect?: ((id: string) => void) | undefined;
  onClose: () => void;
}) {
  const { t } = useTranslation(["workflows", "common"]);
  const detail = useWorkflow(workspaceId, workflowId);
  const runs = useWorkflowRuns(workspaceId, workflowId);
  const list = runs.data?.runs ?? [];
  return (
    <Sheet title={t("runs.title")} onClose={onClose}>
      <div className="wf-passages">
        {detail.data === undefined ? null : (
          <p className="wf-run-name">{detail.data.name}</p>
        )}
        {runs.isPending ? (
          <p className="m-emp">{t("common:loading")}</p>
        ) : runs.isError ? (
          <p role="alert" className="m-emp wf-error">
            {errorText(runs.error)}
          </p>
        ) : list.length === 0 ? (
          <p className="m-emp">{t("runs.empty")}</p>
        ) : (
          <RunGroups
            graph={detail.data?.graph}
            runs={list}
            selectedRunId={selectedRunId}
            onSelect={onSelect}
          />
        )}
      </div>
    </Sheet>
  );
}
