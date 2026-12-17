import type { DevtoolsTrace } from "@felis/shared";
import * as Dialog from "@radix-ui/react-dialog";
import { type ReactNode, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";
import { CloseIcon } from "../ui/close-icon.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { NightlyMark } from "../updates/nightly.tsx";
import { DevtoolsDetail } from "./devtools-detail.tsx";
import { DevtoolsExport } from "./devtools-export.tsx";
import { DevtoolsList } from "./devtools-list.tsx";
import { DevtoolsTimeline } from "./devtools-timeline.tsx";
import { ProblemDot } from "./entry-badge.tsx";
import { buildTrace, type TraceModel, typeColors } from "./trace-model.ts";
import {
  activeModel,
  formatNumber,
  onArrowKey,
  traceModels,
  untracedAgents,
  useListFilters,
  useTrace,
  useWindowPreference,
} from "./use-trace.ts";

const bugIcon =
  "M8 10a4 4 0 0 1 8 0v6a4 4 0 0 1-8 0zM12 6V3M4 13h4M16 13h4M5 8l3 2M19 8l-3 2M5 19l3-2M19 19l-3-2";
const txtIcon =
  "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h6";
const searchIcon = "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-3.5-3.5";
const chipClass =
  "h-6 flex-none rounded-[5px] border border-transparent px-2 font-mono text-[10.5px] font-medium uppercase tracking-wider text-ink-3 hover:bg-hover hover:text-ink-2";
const activeChip = "border-line-2 bg-hover text-ink";
const fieldClass =
  "h-7 w-[92px] rounded-xs border border-line-2 bg-raised px-2 text-right font-mono text-xs text-ink outline-none focus:border-accent";
type Filters = ReturnType<typeof useListFilters>;
type WindowControl = {
  input: string;
  onInput: (text: string) => void;
  onCommit: () => void;
};
function Header({
  trace,
  models,
  windowControl,
  onExport,
  onClose,
}: {
  trace: DevtoolsTrace | undefined;
  models: string[];
  windowControl: WindowControl;
  onExport: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("devtools");
  return (
    <header className="flex flex-none items-center gap-2.5 border-b border-line px-4 py-2.5">
      <LineIcon d={bugIcon} className="size-4 flex-none text-ink-2" />
      <Dialog.Title className="font-semibold tracking-tight">
        {t("title")}
      </Dialog.Title>
      <NightlyMark />
      <span className="h-[18px] w-px flex-none bg-line-2" />
      {trace === undefined ? null : (
        <span className="min-w-0 truncate text-[13px] text-ink-2">
          <span className="font-medium text-ink">{trace.title}</span>
          {trace.channel === null ? null : (
            <span className="text-ink-3"> · #{trace.channel}</span>
          )}
          {models.length === 0 ? null : (
            <span className="text-ink-3">
              {" · "}
              <span className="font-mono text-[12.5px]">
                {models.join(", ")}
              </span>
            </span>
          )}
        </span>
      )}
      <span className="flex-1" />
      <label className="flex items-center gap-1.5 text-xs text-ink-3">
        {t("window")}
        <input
          type="number"
          min={1}
          value={windowControl.input}
          aria-label={t("window")}
          onChange={(event) => windowControl.onInput(event.target.value)}
          onBlur={windowControl.onCommit}
          onKeyDown={(event) => {
            if (event.key === "Enter") windowControl.onCommit();
          }}
          className={fieldClass}
        />
      </label>
      <Button
        variant="secondary"
        size="sm"
        disabled={trace === undefined}
        onClick={onExport}
      >
        <LineIcon d={txtIcon} className="size-4 flex-none" />
        {t("exportButton")}
      </Button>
      <button
        type="button"
        className="icon-btn"
        aria-label={t("close")}
        title={t("close")}
        onClick={onClose}
      >
        <CloseIcon />
      </button>
    </header>
  );
}
function Toolbar({ model, filters }: { model: TraceModel; filters: Filters }) {
  const { t } = useTranslation("devtools");
  const locale = currentLocale();
  const { query, types, issuesOnly } = filters;
  return (
    <div className="flex flex-none items-center gap-1.5 overflow-x-auto border-b border-line px-3 py-1.5">
      <label className="flex h-7 w-[200px] flex-none items-center gap-1.5 rounded-xs border border-line-2 bg-raised px-2 text-[13px] text-ink-3">
        <LineIcon d={searchIcon} className="size-4 flex-none" />
        <input
          value={query}
          onChange={(event) => filters.setQuery(event.target.value)}
          placeholder={t("filters.search")}
          aria-label={t("filters.search")}
          className="w-full bg-transparent text-ink outline-none placeholder:text-ink-3"
        />
      </label>
      <button
        type="button"
        className={cn(chipClass, types.size === 0 && activeChip)}
        onClick={filters.clearTypes}
      >
        {t("filters.all")}
      </button>
      {model.types.map((type) => {
        const on = types.has(type);
        return (
          <button
            key={type}
            type="button"
            className={cn(chipClass, on && activeChip)}
            style={on ? { color: typeColors[type] } : undefined}
            onClick={() => filters.toggleType(type)}
          >
            {type}
          </button>
        );
      })}
      <span className="mx-1 h-[18px] w-px flex-none bg-line-2" />
      <button
        type="button"
        className={cn(
          chipClass,
          "inline-flex items-center gap-1.5 font-sans text-xs normal-case tracking-normal",
          issuesOnly && activeChip,
        )}
        onClick={filters.toggleIssues}
      >
        <ProblemDot severity="error" />
        {t("filters.problems", {
          problems: formatNumber(model.problemCount, locale),
        })}
      </button>
    </div>
  );
}
function Message({
  tone,
  children,
}: {
  tone?: "danger" | undefined;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "grid flex-1 place-items-center text-sm",
        tone === "danger" ? "text-danger" : "text-ink-3",
      )}
    >
      {children}
    </div>
  );
}
type PanelProps = {
  trace: DevtoolsTrace;
  model: TraceModel;
  selected: number;
  windowTokens: number;
  onSelect: (index: number) => void;
  filters: Filters;
};
function Panel({
  trace,
  model,
  selected,
  windowTokens,
  onSelect,
  filters,
}: PanelProps) {
  const { t } = useTranslation("devtools");
  const untraced = untracedAgents(trace.runs);
  return (
    <>
      {untraced.length === 0 ? null : (
        <p
          role="note"
          className="flex flex-none items-center gap-2 border-b border-line bg-raised px-4 py-1.5 text-xs text-ink-3"
        >
          <ProblemDot severity="warn" />
          {t("untraced", { agents: untraced.join(", ") })}
        </p>
      )}
      <DevtoolsTimeline
        model={model}
        selected={selected}
        windowTokens={windowTokens}
        onSelect={onSelect}
      />
      <Toolbar model={model} filters={filters} />
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <DevtoolsList
          model={model}
          selected={selected}
          windowTokens={windowTokens}
          query={filters.query}
          types={filters.types}
          issuesOnly={filters.issuesOnly}
          onSelect={onSelect}
        />
        <DevtoolsDetail
          points={model.points}
          selected={selected}
          windowTokens={windowTokens}
          onSelect={onSelect}
        />
      </div>
    </>
  );
}
function Body({
  query,
  trace,
  model,
  selected,
  windowTokens,
  onSelect,
  filters,
}: {
  query: ReturnType<typeof useTrace>;
  trace: DevtoolsTrace | undefined;
  model: TraceModel | undefined;
  selected: number;
  windowTokens: number;
  onSelect: (index: number) => void;
  filters: Filters;
}) {
  const { t } = useTranslation("devtools");
  if (query.isLoading) return <Message>{t("loading")}</Message>;
  if (query.error !== null) {
    return <Message tone="danger">{query.error.message}</Message>;
  }
  if (!trace || !model || model.points.length === 0) {
    return <Message>{t("empty")}</Message>;
  }
  return (
    <Panel
      trace={trace}
      model={model}
      selected={selected}
      windowTokens={windowTokens}
      onSelect={onSelect}
      filters={filters}
    />
  );
}

function useSelection(model: TraceModel | undefined) {
  const [picked, setPicked] = useState<number | null>(null);
  const last = model === undefined ? 0 : Math.max(0, model.points.length - 1);
  const selected = picked === null ? last : Math.min(Math.max(picked, 0), last);
  return { setPicked, last, selected };
}

export function DevtoolsDialog({
  threadId,
  onClose,
}: {
  threadId: string;
  onClose: () => void;
}) {
  const traceQuery = useTrace(threadId);
  const trace = traceQuery.data;
  const modelName = activeModel(trace);
  const { windowTokens, windowInput, setWindowInput, commitWindow } =
    useWindowPreference(modelName);
  const model = useMemo(
    () => (trace === undefined ? undefined : buildTrace(trace, windowTokens)),
    [trace, windowTokens],
  );
  const filters = useListFilters();
  const { setPicked, last, selected } = useSelection(model);
  const [exportOpen, setExportOpen] = useState(false);
  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60 backdrop-blur-[3px]" />
        <Dialog.Content
          aria-describedby={undefined}
          onKeyDown={(event) =>
            onArrowKey(event, selected, last, setPicked, exportOpen)
          }
          onEscapeKeyDown={(event) => {
            if (exportOpen) {
              event.preventDefault();
              setExportOpen(false);
            }
          }}
          className="fixed top-1/2 left-1/2 z-40 flex h-[92dvh] w-[95vw] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[var(--r-lg)] border border-line-2 bg-panel text-ink shadow-[0_30px_90px_rgb(0_0_0/0.7)]"
        >
          <Header
            trace={trace}
            models={trace === undefined ? [] : traceModels(trace)}
            windowControl={{
              input: windowInput,
              onInput: setWindowInput,
              onCommit: commitWindow,
            }}
            onExport={() => setExportOpen(true)}
            onClose={onClose}
          />
          <div className="flex min-h-0 flex-1 flex-col">
            <Body
              query={traceQuery}
              trace={trace}
              model={model}
              selected={selected}
              windowTokens={windowTokens}
              onSelect={setPicked}
              filters={filters}
            />
          </div>
          {exportOpen && trace !== undefined && model !== undefined ? (
            <DevtoolsExport
              trace={trace}
              selected={selected}
              windowTokens={windowTokens}
              onClose={() => setExportOpen(false)}
            />
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
