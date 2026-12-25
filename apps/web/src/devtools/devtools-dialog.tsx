import type { DevtoolsLive as LiveSnapshot } from "@felis/shared";
import * as Dialog from "@radix-ui/react-dialog";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { Dither } from "../kit/bits.tsx";
import { useDesktop } from "../kit/device.ts";
import { DevtoolsExport } from "./devtools-export.tsx";
import {
  DevtoolsHeader,
  type DevtoolsTab,
  DevtoolsTabs,
} from "./devtools-header.tsx";
import { DevtoolsHistoryBody } from "./devtools-history.tsx";
import { DevtoolsLive } from "./devtools-live.tsx";
import { entryTitle } from "./trace-export.ts";
import { buildTrace, type TraceModel } from "./trace-model.ts";
import { useLive } from "./use-live.ts";
import {
  activeModel,
  onArrowKey,
  traceModels,
  useListFilters,
  useTrace,
  useWindowPreference,
} from "./use-trace.ts";

function useRefreshTraceOnEnd(
  live: LiveSnapshot | undefined,
  threadId: string,
) {
  const queryClient = useQueryClient();
  const previous = useRef(new Map<string, string>());
  useEffect(() => {
    if (live === undefined) return;
    const current = new Map(
      live.runs.map((run) => [run.runId, run.threadId] as const),
    );
    let ended = false;
    for (const [runId, runThread] of previous.current) {
      if (!current.has(runId) && runThread === threadId) ended = true;
    }
    previous.current = current;
    if (ended) {
      void queryClient.invalidateQueries({
        queryKey: ["devtools", "trace", threadId],
      });
    }
  }, [live, threadId, queryClient]);
}

function useSelection(model: TraceModel | undefined) {
  const [picked, setPicked] = useState<number | null>(null);
  const [stepped, setStepped] = useState<number | null>(null);
  const last = model === undefined ? 0 : Math.max(0, model.points.length - 1);
  const clamp = (value: number) => Math.min(Math.max(value, 0), last);
  const selected = picked === null ? last : clamp(picked);
  const stepIndex = stepped === null ? last : clamp(stepped);
  return {
    selected,
    stepIndex,
    last,
    select: (index: number) => setPicked(clamp(index)),
    selectStep: (index: number) => {
      setPicked(clamp(index));
      setStepped(clamp(index));
    },
    now: () => setStepped(null),
  };
}

function useDevtoolsState(threadId: string) {
  const traceQuery = useTrace(threadId);
  const trace = traceQuery.data;
  const modelName = activeModel(trace);
  const win = useWindowPreference(modelName);
  const model = useMemo(
    () =>
      trace === undefined ? undefined : buildTrace(trace, win.windowTokens),
    [trace, win.windowTokens],
  );
  const filters = useListFilters();
  const selection = useSelection(model);
  const [exportOpen, setExportOpen] = useState(false);
  const [tab, setTab] = useState<DevtoolsTab>("history");
  const { live, failed } = useLive();
  useRefreshTraceOnEnd(live, threadId);
  function changeTab(next: DevtoolsTab): void {
    setTab(next);
    if (next !== "history") setExportOpen(false);
  }
  return {
    traceQuery,
    trace,
    model,
    win,
    filters,
    selection,
    exportOpen,
    setExportOpen,
    tab,
    changeTab,
    live,
    failed,
  };
}

type DialogState = ReturnType<typeof useDevtoolsState>;

function DialogMain({
  state,
  threadId,
  workspaceId,
  detailOpen,
  onOpenDetail,
  desktop,
}: {
  state: DialogState;
  threadId: string;
  workspaceId: string;
  detailOpen: boolean;
  onOpenDetail: () => void;
  desktop: boolean;
}) {
  const { traceQuery, trace, model, selection, win, filters, live, tab } =
    state;
  return (
    <>
      {!desktop && !(tab === "history" && detailOpen) ? (
        <div className="m-dps">
          <DevtoolsTabs
            tab={tab}
            onTabChange={state.changeTab}
            liveCount={live?.runs.length ?? 0}
          />
        </div>
      ) : null}
      {tab === "live" ? (
        <DevtoolsLive
          live={live}
          failed={state.failed}
          threadId={threadId}
          onOpenHistory={() => state.changeTab("history")}
        />
      ) : (
        <DevtoolsHistoryBody
          threadId={threadId}
          workspaceId={workspaceId}
          query={traceQuery}
          trace={trace}
          model={model}
          selected={selection.selected}
          stepIndex={selection.stepIndex}
          windowTokens={win.windowTokens}
          windowControl={{
            input: win.windowInput,
            onInput: win.setWindowInput,
            onCommit: win.commitWindow,
          }}
          filters={filters}
          onSelect={selection.select}
          onSelectStep={selection.selectStep}
          onNow={selection.now}
          detailOpen={detailOpen}
          onOpenDetail={onOpenDetail}
        />
      )}
    </>
  );
}

function ExportLayer({
  state,
  onClose,
}: {
  state: DialogState;
  onClose: () => void;
}) {
  const { trace, selection, win, tab, exportOpen } = state;
  if (tab !== "history" || !exportOpen || trace === undefined) return null;
  return (
    <DevtoolsExport
      trace={trace}
      selected={selection.selected}
      windowTokens={win.windowTokens}
      onClose={onClose}
    />
  );
}

function DialogContent({
  threadId,
  workspaceId,
  onClose,
}: {
  threadId: string;
  workspaceId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("devtools");
  const desktop = useDesktop();
  const state = useDevtoolsState(threadId);
  const { trace, model, selection, filters, live, tab } = state;
  const [detailOpen, setDetailOpen] = useState(false);
  const selectedPoint = model?.points[selection.selected];
  const title = desktop
    ? ""
    : tab === "history" && detailOpen && selectedPoint !== undefined
      ? entryTitle(selectedPoint.entry, currentLocale())
      : t("title");
  function back(): void {
    if (!desktop && tab === "history" && detailOpen) setDetailOpen(false);
    else onClose();
  }
  return (
    <Dialog.Content
      aria-describedby={undefined}
      className="m-scr m-stu m-pro m-fade m-dlg"
      onKeyDown={(event) => {
        if (tab === "history") {
          onArrowKey(
            event,
            selection.selected,
            selection.last,
            selection.select,
            state.exportOpen,
          );
        }
      }}
      onEscapeKeyDown={(event) => {
        if (state.exportOpen) {
          event.preventDefault();
          state.setExportOpen(false);
        } else if (!desktop && tab === "history" && detailOpen) {
          event.preventDefault();
          setDetailOpen(false);
        }
      }}
    >
      <div className="m-sky" aria-hidden="true">
        <Dither />
      </div>
      <DevtoolsHeader
        tab={tab}
        onTabChange={state.changeTab}
        liveCount={live?.runs.length ?? 0}
        trace={trace}
        models={trace === undefined ? [] : traceModels(trace)}
        agent={trace?.runs.at(-1)?.agent ?? live?.runs[0]?.agent}
        query={filters.query}
        onQueryChange={filters.setQuery}
        onExport={() => {
          if (trace !== undefined) state.setExportOpen(true);
        }}
        onClose={onClose}
        title={title}
        onBack={back}
      />
      <DialogMain
        state={state}
        threadId={threadId}
        workspaceId={workspaceId}
        detailOpen={detailOpen}
        onOpenDetail={() => setDetailOpen(true)}
        desktop={desktop}
      />
      <ExportLayer state={state} onClose={() => state.setExportOpen(false)} />
    </Dialog.Content>
  );
}

export function DevtoolsDialog({
  threadId,
  workspaceId,
  onClose,
}: {
  threadId: string;
  workspaceId: string;
  onClose: () => void;
}) {
  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <DialogContent
          threadId={threadId}
          workspaceId={workspaceId}
          onClose={onClose}
        />
      </Dialog.Portal>
    </Dialog.Root>
  );
}
