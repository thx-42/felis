import type { DevtoolsTrace } from "@felis/shared";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useDesktop } from "../kit/device.ts";
import { DevtoolsDetail } from "./devtools-detail.tsx";
import { DevtoolsList } from "./devtools-list.tsx";
import { DevtoolsTimeline } from "./devtools-timeline.tsx";
import { ContextWindow } from "./devtools-window.tsx";
import type { TraceModel } from "./trace-model.ts";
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

export function DevtoolsHistoryBody({
  query,
  trace,
  model,
  selected,
  stepIndex,
  windowTokens,
  windowControl,
  filters,
  onSelect,
  onSelectStep,
  onNow,
  detailOpen,
  onOpenDetail,
}: {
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
}) {
  const { t } = useTranslation("devtools");
  const desktop = useDesktop();
  if (query.isLoading) return <Message>{t("loading")}</Message>;
  if (query.error !== null) {
    return <Message>{query.error.message}</Message>;
  }
  if (!trace || !model || model.points.length === 0) {
    return <Message>{t("empty")}</Message>;
  }
  const points = model.points;
  const selectFromList = (index: number) => {
    onSelect(index);
    if (!desktop) onOpenDetail();
  };
  const detail = (
    <DevtoolsDetail points={points} selected={selected} onSelect={onSelect} />
  );
  const context = (
    <ContextWindow
      points={points}
      stepIndex={stepIndex}
      selected={selected}
      windowTokens={windowTokens}
      windowControl={windowControl}
      onSelect={onSelect}
    />
  );
  const timeline = (
    <DevtoolsTimeline
      model={model}
      windowTokens={windowTokens}
      stepIndex={stepIndex}
      onSelectStep={onSelectStep}
      onNow={onNow}
    />
  );
  if (desktop) {
    return (
      <>
        <Untraced trace={trace} />
        <div className="m-dvt">
          <DevtoolsList
            model={model}
            selected={selected}
            step={stepIndex}
            filters={filters}
            onSelect={onSelect}
            showSearch={false}
          />
          {detail}
          {context}
        </div>
        {timeline}
      </>
    );
  }
  return (
    <>
      <Untraced trace={trace} />
      {detailOpen ? (
        <div className="m-dpd">
          {detail}
          {context}
        </div>
      ) : (
        <DevtoolsList
          model={model}
          selected={selected}
          step={stepIndex}
          filters={filters}
          onSelect={selectFromList}
          showSearch
        />
      )}
      {timeline}
    </>
  );
}
