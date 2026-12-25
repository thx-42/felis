import type { DevtoolsEntry, DevtoolsEntryType, Locale } from "@felis/shared";
import { Fragment, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { SearchField } from "../kit/controls.tsx";
import { skin } from "../kit/hue.ts";
import { cn } from "../lib/cn.ts";
import { EntryLabel, ProblemMark } from "./entry-badge.tsx";
import { entryTitle } from "./trace-export.ts";
import {
  durationScaleMs,
  entryHue,
  severityOf,
  type TraceModel,
  type TracePoint,
} from "./trace-model.ts";
import {
  formatCompact,
  formatDuration,
  type useListFilters,
} from "./use-trace.ts";

type Filters = ReturnType<typeof useListFilters>;
type Group = "all" | "requests" | "tools" | "auth" | "problems";

const groups: readonly { id: Group; types?: DevtoolsEntryType[] }[] = [
  { id: "all" },
  { id: "requests", types: ["REQUEST"] },
  { id: "tools", types: ["CALL", "RESULT"] },
  { id: "auth", types: ["AUTH"] },
];

function sameTypes(
  current: ReadonlySet<DevtoolsEntryType>,
  wanted: readonly DevtoolsEntryType[] | undefined,
): boolean {
  if (wanted === undefined) return current.size === 0;
  return (
    current.size === wanted.length && wanted.every((type) => current.has(type))
  );
}

function activeGroup(filters: Filters): Group | undefined {
  if (filters.issuesOnly) return "problems";
  return groups.find((group) => sameTypes(filters.types, group.types))?.id;
}

function haystack(point: TracePoint): string {
  const entry = point.entry;
  const raw = entry.raw === null ? "" : JSON.stringify(entry.raw);
  return [entryTitle(entry), entry.type, entry.content ?? "", raw]
    .join(" ")
    .toLowerCase();
}

function tokenText(point: TracePoint, locale: Locale): string {
  const entry = point.entry;
  if (entry.type === "REQUEST") {
    return formatCompact(entry.inputTokens ?? point.total, locale);
  }
  if (entry.tokens === null) return "";
  const sign = entry.category === null ? "" : "+";
  return `${sign}${formatCompact(entry.tokens, locale)}`;
}

function durationWidth(entry: DevtoolsEntry): number {
  if (entry.durationMs === null || entry.durationMs <= 0) return 0;
  return Math.max(3, Math.min(100, (entry.durationMs / durationScaleMs) * 100));
}

function Row({
  point,
  selected,
  dim,
  onSelect,
}: {
  point: TracePoint;
  selected: number;
  dim: boolean;
  onSelect: (index: number) => void;
}) {
  const locale = currentLocale();
  const entry = point.entry;
  const indented = /CALL|AUTH|RESULT|THINK/.test(entry.type);
  const duration = formatDuration(entry.durationMs, locale);
  return (
    <button
      type="button"
      className={cn(
        "m-dr",
        point.index === selected && "m-on",
        dim && "m-ft",
        indented && "m-in",
      )}
      style={skin({ h: entryHue(entry) })}
      title={entryTitle(entry, locale)}
      aria-current={point.index === selected ? "true" : undefined}
      onClick={() => onSelect(point.index)}
    >
      <i className={entry.type === "THINK" ? "m-g" : undefined} />
      <EntryLabel type={entry.type} />
      <span className="m-tt2">{entryTitle(entry, locale)}</span>
      {severityOf(point) === undefined ? null : <ProblemMark />}
      <span className="m-nb">{tokenText(point, locale)}</span>
      <span className="m-wf2">
        <u style={{ width: `${durationWidth(entry)}%` }} />
      </span>
      <span className="m-ms">{duration}</span>
    </button>
  );
}

function Chips({ model, filters }: { model: TraceModel; filters: Filters }) {
  const { t } = useTranslation("devtools");
  const locale = currentLocale();
  const active = activeGroup(filters);
  const labels: Record<Group, string> = {
    all: t("filters.all"),
    requests: t("filters.requests"),
    tools: t("filters.tools"),
    auth: t("filters.auth"),
    problems: t("filters.problems", {
      problems: formatCompact(model.problemCount, locale),
    }),
  };
  function pick(id: Group): void {
    if (id === "problems") filters.selectProblems();
    else if (id === "all") filters.showAll();
    else
      filters.selectTypes(groups.find((group) => group.id === id)?.types ?? []);
  }
  return (
    <fieldset className="m-set0 m-chips" aria-label={t("filters.label")}>
      {["all", "requests", "tools", "auth", "problems"].map((id) => (
        <button
          key={id}
          type="button"
          className={cn(active === id && "m-on")}
          aria-pressed={active === id}
          onClick={() => pick(id as Group)}
        >
          {labels[id as Group]}
        </button>
      ))}
    </fieldset>
  );
}

function Search({
  query,
  onChange,
}: {
  query: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation("devtools");
  return (
    <div className="m-dls-search">
      <SearchField
        placeholder={t("filters.search")}
        value={query}
        onChange={onChange}
      />
    </div>
  );
}

function Empty() {
  const { t } = useTranslation("devtools");
  return (
    <p className="m-hint2" style={{ padding: "18px 8px" }}>
      {t("list.empty")}
    </p>
  );
}

/** Says where a turn starts: at each message someone wrote. */
function TurnHead({ points, at }: { points: TracePoint[]; at: TracePoint }) {
  const { t } = useTranslation("devtools");
  if (at.entry.type === "USER") {
    const turn = points.filter(
      (point) => point.entry.type === "USER" && point.index <= at.index,
    ).length;
    return <h4>{t("list.turn", { turn })}</h4>;
  }
  return at.index === 0 ? <h4>{t("list.start")}</h4> : null;
}

export function DevtoolsList({
  model,
  selected,
  step,
  filters,
  onSelect,
  showSearch,
}: {
  model: TraceModel;
  selected: number;
  step: number;
  filters: Filters;
  onSelect: (index: number) => void;
  showSearch: boolean;
}) {
  const { t } = useTranslation("devtools");
  const needle = filters.query.trim().toLowerCase();
  const rows = useMemo(
    () =>
      model.points.filter((point) => {
        if (filters.types.size > 0 && !filters.types.has(point.entry.type)) {
          return false;
        }
        if (filters.issuesOnly && point.issues.length === 0) return false;
        return needle === "" || haystack(point).includes(needle);
      }),
    [model.points, filters.types, filters.issuesOnly, needle],
  );
  const whole = rows.length === model.points.length;
  return (
    <div className="m-dls">
      {showSearch ? (
        <Search query={filters.query} onChange={filters.setQuery} />
      ) : null}
      <Chips model={model} filters={filters} />
      <section className="m-dll" aria-label={t("list.label")}>
        {rows.length === 0 ? (
          <Empty />
        ) : (
          rows.map((point) => (
            <Fragment key={point.index}>
              {whole ? <TurnHead points={model.points} at={point} /> : null}
              <Row
                point={point}
                selected={selected}
                dim={point.index > step}
                onSelect={onSelect}
              />
            </Fragment>
          ))
        )}
      </section>
    </div>
  );
}
