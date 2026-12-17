import type { DevtoolsTrace } from "@felis/shared";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { cn } from "../lib/cn.ts";
import { LineIcon } from "../ui/line-icon.tsx";
import { DevtoolsDetail } from "./devtools-detail.tsx";
import { DevtoolsList } from "./devtools-list.tsx";
import { DevtoolsTimeline } from "./devtools-timeline.tsx";
import { ProblemDot } from "./entry-badge.tsx";
import { type TraceModel, typeColors } from "./trace-model.ts";
import {
  formatNumber,
  untracedAgents,
  type useListFilters,
  type useTrace,
} from "./use-trace.ts";

const searchIcon = "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-3.5-3.5";
const chipClass =
  "h-6 flex-none rounded-[5px] border border-transparent px-2 font-mono text-[10.5px] font-medium uppercase tracking-wider text-ink-3 hover:bg-hover hover:text-ink-2";
const activeChip = "border-line-2 bg-hover text-ink";

type Filters = ReturnType<typeof useListFilters>;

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

export function DevtoolsHistoryBody({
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
