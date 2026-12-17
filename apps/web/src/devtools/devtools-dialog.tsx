import type { DevtoolsLive as LiveSnapshot } from "@felis/shared";
import * as Dialog from "@radix-ui/react-dialog";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { DevtoolsExport } from "./devtools-export.tsx";
import { DevtoolsHeader, type DevtoolsTab } from "./devtools-header.tsx";
import { DevtoolsHistoryBody } from "./devtools-history.tsx";
import { DevtoolsLive } from "./devtools-live.tsx";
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
  const last = model === undefined ? 0 : Math.max(0, model.points.length - 1);
  const selected = picked === null ? last : Math.min(Math.max(picked, 0), last);
  return { setPicked, last, selected };
}

function useDevtoolsState(threadId: string) {
  const traceQuery = useTrace(threadId);
  const trace = traceQuery.data;
  const modelName = activeModel(trace);
  const window = useWindowPreference(modelName);
  const model = useMemo(
    () =>
      trace === undefined ? undefined : buildTrace(trace, window.windowTokens),
    [trace, window.windowTokens],
  );
  const filters = useListFilters();
  const selection = useSelection(model);
  const [exportOpen, setExportOpen] = useState(false);
  const [tab, setTab] = useState<DevtoolsTab>("live");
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
    window,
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
}: {
  state: DialogState;
  threadId: string;
}) {
  const { trace, model, selection, window, filters, live, tab } = state;
  if (tab === "live") {
    return (
      <DevtoolsLive
        live={live}
        failed={state.failed}
        threadId={threadId}
        onOpenHistory={() => state.changeTab("history")}
      />
    );
  }
  return (
    <DevtoolsHistoryBody
      query={state.traceQuery}
      trace={trace}
      model={model}
      selected={selection.selected}
      windowTokens={window.windowTokens}
      onSelect={selection.setPicked}
      filters={filters}
    />
  );
}

function ExportLayer({
  state,
  onClose,
}: {
  state: DialogState;
  onClose: () => void;
}) {
  const { trace, model, selection, window, tab, exportOpen } = state;
  if (
    tab !== "history" ||
    !exportOpen ||
    trace === undefined ||
    model === undefined
  ) {
    return null;
  }
  return (
    <DevtoolsExport
      trace={trace}
      selected={selection.selected}
      windowTokens={window.windowTokens}
      onClose={onClose}
    />
  );
}

function DialogContent({
  threadId,
  onClose,
}: {
  threadId: string;
  onClose: () => void;
}) {
  const state = useDevtoolsState(threadId);
  const { trace, selection, window, live, tab } = state;
  const { selected, setPicked, last } = selection;
  return (
    <Dialog.Content
      aria-describedby={undefined}
      onKeyDown={(event) => {
        if (tab === "history") {
          onArrowKey(event, selected, last, setPicked, state.exportOpen);
        }
      }}
      onEscapeKeyDown={(event) => {
        if (state.exportOpen) {
          event.preventDefault();
          state.setExportOpen(false);
        }
      }}
      className="fixed top-1/2 left-1/2 z-40 flex h-[92dvh] w-[95vw] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[var(--r-lg)] border border-line-2 bg-panel text-ink shadow-[var(--shadow-pop)]"
    >
      <DevtoolsHeader
        tab={tab}
        onTabChange={state.changeTab}
        liveCount={live?.runs.length ?? 0}
        trace={trace}
        models={trace === undefined ? [] : traceModels(trace)}
        windowControl={{
          input: window.windowInput,
          onInput: window.setWindowInput,
          onCommit: window.commitWindow,
        }}
        onExport={() => state.setExportOpen(true)}
        onClose={onClose}
      />
      <div className="flex min-h-0 flex-1 flex-col">
        <DialogMain state={state} threadId={threadId} />
      </div>
      <ExportLayer state={state} onClose={() => state.setExportOpen(false)} />
    </Dialog.Content>
  );
}

export function DevtoolsDialog({
  threadId,
  onClose,
}: {
  threadId: string;
  onClose: () => void;
}) {
  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60 backdrop-blur-[3px]" />
        <DialogContent threadId={threadId} onClose={onClose} />
      </Dialog.Portal>
    </Dialog.Root>
  );
}
