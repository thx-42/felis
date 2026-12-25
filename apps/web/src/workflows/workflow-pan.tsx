import type { SensorView, SidebarMember, WorkflowSummary } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { currentLocale } from "../i18n/i18n.ts";
import { Switch } from "../kit/controls.tsx";
import { skin } from "../kit/hue.ts";
import { Icon } from "../kit/icon.tsx";
import { errorText } from "../settings/errors.ts";
import { Face } from "../shell/faces.tsx";
import { DeleteWorkflow } from "./delete-workflow.tsx";
import { nodeSummary } from "./node-summary.ts";
import {
  familyHue,
  isTriggerNode,
  memberForAgent,
  primaryAgentHandle,
  sensorNameOf,
  triggerHeadline,
  triggerOf,
} from "./phrase-text.ts";
import { useSaveWorkflow, useSavingWorkflow, useWorkflow } from "./queries.ts";
import { runAtLabel } from "./run-labels.ts";
import { RunPill } from "./run-pill.tsx";
import { useWorkspaceSensors } from "./sensor-options.ts";
import { StepMark } from "./step-mark.tsx";
import { useStepWords } from "./step-words.ts";

type Query = ReturnType<typeof useWorkflow>;

function Lead({ member }: { member: SidebarMember | undefined }) {
  if (member === undefined) {
    return (
      <span className="m-ic wf-pan-ic">
        <Icon name="bolt" />
      </span>
    );
  }
  return (
    <Face
      who={{
        handle: member.handle,
        name: member.displayName,
        appearance: member.appearance,
        avatarUrl: member.avatarUrl,
      }}
      size={42}
    />
  );
}

function PanHead({
  workflow,
  member,
  headline,
  expanded,
  disabled,
  saving,
  onToggle,
  onActive,
}: {
  workflow: WorkflowSummary;
  member: SidebarMember | undefined;
  headline: ReactNode;
  expanded: boolean;
  disabled: boolean;
  saving: boolean;
  onToggle: () => void;
  onActive: (active: boolean) => void;
}) {
  return (
    <div className="m-flx">
      <button
        type="button"
        className="m-flx m-gr wf-pan-head"
        aria-expanded={expanded}
        onClick={onToggle}
      >
        <Lead member={member} />
        <span className="m-gr">
          <h3>{workflow.name}</h3>
          <p>{headline}</p>
        </span>
      </button>
      <Switch
        label={workflow.name}
        checked={workflow.active}
        disabled={disabled || saving}
        onChange={onActive}
      />
    </div>
  );
}

function PanFlow({
  detail,
  sensors,
}: {
  detail: Query;
  sensors: readonly SensorView[];
}) {
  const { t } = useTranslation(["workflows", "common"]);
  const graph = detail.data?.graph;
  const wordsOf = useStepWords(graph && primaryAgentHandle(graph));
  if (graph === undefined) {
    return detail.isError ? (
      <p role="alert" className="wf-tools-error">
        {errorText(detail.error)}
      </p>
    ) : (
      <p className="m-emp">{t("common:loading")}</p>
    );
  }
  const sensorName = (id: string) => sensorNameOf(sensors, id);
  return (
    <div className="m-flow">
      {graph.nodes.map((node) => (
        <div key={node.id} style={skin({ h: familyHue(node.type) })}>
          <small>{t(`steps.${node.type}`)}</small>
          <span className="first-letter:uppercase">
            {isTriggerNode(node)
              ? (node.label ?? nodeSummary(node, t, sensorName))
              : wordsOf(node)}
          </span>
          <StepMark node={node} />
        </div>
      ))}
    </div>
  );
}

function PanBody({
  workspaceId,
  workflow,
  detail,
  sensors,
}: {
  workspaceId: string;
  workflow: WorkflowSummary;
  detail: Query;
  sensors: readonly SensorView[];
}) {
  const { t } = useTranslation("workflows");
  const locale = currentLocale();
  return (
    <>
      <PanFlow detail={detail} sensors={sensors} />
      <div className="m-flx wf-pan-foot">
        {workflow.lastRun === null ? (
          <span className="m-pc2">{t("list.never")}</span>
        ) : (
          <RunPill status={workflow.lastRun.status}>
            {runAtLabel(workflow.lastRun, locale, t)}
          </RunPill>
        )}
        <span className="m-gr" />
        <DeleteWorkflow
          workspaceId={workspaceId}
          id={workflow.id}
          name={workflow.name}
        />
        <Link
          to="/w/$workspaceId/workflows"
          params={{ workspaceId }}
          search={{ id: workflow.id }}
          className="m-bt m-sm"
        >
          {t("list.edit")}
        </Link>
      </div>
    </>
  );
}

function Headline({
  detail,
  language,
  sensors,
}: {
  detail: Query;
  language: string;
  sensors: readonly SensorView[];
}) {
  const { t } = useTranslation(["workflows", "common"]);
  if (detail.data === undefined) {
    return detail.isError ? errorText(detail.error) : t("common:loading");
  }
  const trigger = triggerOf(detail.data.graph);
  if (trigger === undefined) return t("trigger.headline.none");
  return triggerHeadline(trigger, t, language, sensors);
}

/** One automation in the list: who runs it, when, its steps and its last run. */
export function WorkflowPan({
  workspaceId,
  workflow,
  expanded,
  onToggle,
}: {
  workspaceId: string;
  workflow: WorkflowSummary;
  expanded: boolean;
  onToggle: () => void;
}) {
  const { i18n } = useTranslation("workflows");
  const detail = useWorkflow(workspaceId, workflow.id);
  const sensors = useWorkspaceSensors();
  const members = useSidebar(workspaceId).data?.members ?? [];
  const save = useSaveWorkflow(workspaceId, workflow.id);
  const saving = useSavingWorkflow(workspaceId, workflow.id);
  const member = memberForAgent(
    members,
    detail.data === undefined
      ? undefined
      : primaryAgentHandle(detail.data.graph),
  );
  const language = i18n.resolvedLanguage ?? i18n.language;
  const onActive = (active: boolean) => {
    const data = detail.data;
    if (data === undefined) return;
    save.mutate({
      name: data.name,
      description: data.description,
      graph: data.graph,
      active,
      baseUpdatedAt: data.updatedAt,
    });
  };
  return (
    <article className="m-pan wf-pan">
      <PanHead
        workflow={workflow}
        member={member}
        headline={
          <Headline detail={detail} language={language} sensors={sensors} />
        }
        expanded={expanded}
        disabled={detail.data === undefined}
        saving={saving}
        onToggle={onToggle}
        onActive={onActive}
      />
      {save.error === null ? null : (
        <p role="alert" className="wf-tools-error">
          {errorText(save.error)}
        </p>
      )}
      {expanded ? (
        <PanBody
          workspaceId={workspaceId}
          workflow={workflow}
          detail={detail}
          sensors={sensors}
        />
      ) : null}
    </article>
  );
}
