import type { DevtoolsTrace } from "@felis/shared";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useDesktop } from "../kit/device.ts";
import { DevtoolsDetail } from "./devtools-detail.tsx";
import { DevtoolsList } from "./devtools-list.tsx";
import { DevtoolsTimeline } from "./devtools-timeline.tsx";
import { ContextWindow } from "./devtools-window.tsx";
import type { TraceModel, TracePoint } from "./trace-model.ts";
import {
  untracedAgents,
  type useListFilters,
  type useTrace,
  type WindowControl,
} from "./use-trace.ts";

type Filters = ReturnType<typeof useListFilters>;

function Message({ children }: { children: ReactNode }) {
  return <div className="m-dvt-msg">{children}</div>;
}

function Untraced({ trace }: { trace: DevtoolsTrace }) {
  const { t } = useTranslation("devtools");
  const agents = untracedAgents(trace.runs);
  if (agents.length === 0) return null;
  return (
    <p role="note" className="m-dvt-note">
      {t("untraced", { agents: agents.join(", ") })}
    </p>
  );
}

type HistoryProps = {
  threadId: string;
  workspaceId: string;
  query: ReturnType<typeof useTrace>;
  trace: DevtoolsTrace | undefined;
  model: TraceModel | undefined;
  selected: number;
  stepIndex: number;
  windowTokens: number;
  windowControl: WindowControl;
  filters: Filters;
  onSelect: (index: number) => void;
  onSelectStep: (index: number) => void;
  onNow: () => void;
  detailOpen: boolean;
  onOpenDetail: () => void;
};

type ViewProps = Omit<HistoryProps, "query" | "trace" | "model"> & {
  trace: DevtoolsTrace;
  model: TraceModel;
  points: readonly TracePoint[];
};

function HistoryState({
  query,
  trace,
  model,
}: Pick<HistoryProps, "query" | "trace" | "model">) {
  const { t } = useTranslation("devtools");
  if (query.isLoading) return <Message>{t("loading")}</Message>;
  if (query.error !== null) return <Message>{query.error.message}</Message>;
  if (!trace || !model || model.points.length === 0) {
    return <Message>{t("empty")}</Message>;
  }
  return null;
}

function Detail({
  points,
  selected,
  onSelect,
  threadId,
  workspaceId,
}: Pick<
  ViewProps,
  "points" | "selected" | "onSelect" | "threadId" | "workspaceId"
>) {
  return (
    <DevtoolsDetail
      points={points}
      selected={selected}
      onSelect={onSelect}
      threadId={threadId}
      workspaceId={workspaceId}
    />
  );
}

function Context({
  points,
  stepIndex,
  selected,
  windowTokens,
  windowControl,
  onSelect,
}: Pick<
  ViewProps,
  | "points"
  | "stepIndex"
  | "selected"
  | "windowTokens"
  | "windowControl"
  | "onSelect"
>) {
  return (
    <ContextWindow
      points={points}
      stepIndex={stepIndex}
      selected={selected}
      windowTokens={windowTokens}
      windowControl={windowControl}
      onSelect={onSelect}
    />
  );
}

function DesktopHistory(props: ViewProps) {
  const { trace, model } = props;
  return (
    <>
      <Untraced trace={trace} />
      <div className="m-dvt">
        <DevtoolsList
          model={model}
          selected={props.selected}
          step={props.stepIndex}
          filters={props.filters}
          onSelect={props.onSelect}
          showSearch={false}
        />
        <Detail {...props} />
        <Context {...props} />
      </div>
      <DevtoolsTimeline
        model={model}
        windowTokens={props.windowTokens}
        stepIndex={props.stepIndex}
        onSelectStep={props.onSelectStep}
        onNow={props.onNow}
      />
    </>
  );
}

function MobileHistory(props: ViewProps) {
  const { trace, model } = props;
  const selectFromList = (index: number) => {
    props.onSelect(index);
    props.onOpenDetail();
  };
  return (
    <>
      <Untraced trace={trace} />
      {props.detailOpen ? (
        <div className="m-dpd">
          <Detail {...props} />
          <Context {...props} />
        </div>
      ) : (
        <DevtoolsList
          model={model}
          selected={props.selected}
          step={props.stepIndex}
          filters={props.filters}
          onSelect={selectFromList}
          showSearch
        />
      )}
      <DevtoolsTimeline
        model={model}
        windowTokens={props.windowTokens}
        stepIndex={props.stepIndex}
        onSelectStep={props.onSelectStep}
        onNow={props.onNow}
      />
    </>
  );
}

export function DevtoolsHistoryBody(props: HistoryProps) {
  const desktop = useDesktop();
  const { query, trace, model } = props;
  if (
    query.isLoading ||
    query.error !== null ||
    trace === undefined ||
    model === undefined ||
    model.points.length === 0
  ) {
    return <HistoryState query={query} trace={trace} model={model} />;
  }
  const view = { ...props, trace, model, points: model.points };
  return desktop ? <DesktopHistory {...view} /> : <MobileHistory {...view} />;
}
