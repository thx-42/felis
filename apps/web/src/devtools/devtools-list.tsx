import type { DevtoolsEntryType, Locale } from "@felis/shared";
import { Fragment, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { cn } from "../lib/cn.ts";
import { EntryBadge, ProblemDot } from "./entry-badge.tsx";
import { entrySource, entryTitle } from "./trace-export.ts";
import {
  entryColor,
  severityOf,
  type TraceModel,
  type TracePoint,
} from "./trace-model.ts";
import {
  contextPercent,
  formatCompact,
  formatDuration,
  formatPercent,
} from "./use-trace.ts";

type Filter = {
  types: ReadonlySet<DevtoolsEntryType>;
  issuesOnly: boolean;
};

function haystack(point: TracePoint): string {
  const entry = point.entry;
  const raw = entry.raw === null ? "" : JSON.stringify(entry.raw);
  const parts = [
    entryTitle(entry),
    entrySource(entry),
    entry.type,
    entry.content ?? "",
    raw,
  ];
  return parts.join(" ").toLowerCase();
}

function matches(point: TracePoint, filter: Filter, needle: string): boolean {
  if (filter.types.size > 0 && !filter.types.has(point.entry.type)) {
    return false;
  }
  if (filter.issuesOnly && point.issues.length === 0) return false;
  return needle === "" || haystack(point).includes(needle);
}

function tokenText(point: TracePoint, locale: Locale): string {
  const entry = point.entry;
  if (entry.type === "REQUEST") {
    const input = entry.inputTokens ?? point.total;
    const output =
      entry.outputTokens === null
        ? "—"
        : formatCompact(entry.outputTokens, locale);
    return `${formatCompact(input, locale)} → ${output}`;
  }
  if (entry.tokens === null) return "";
  const sign = entry.category === null ? "" : "+";
  return `${sign}${formatCompact(entry.tokens, locale)}`;
}

function gaugeColor(percent: number): string {
  if (percent >= 90) return "var(--danger)";
  if (percent >= 75) return "var(--warn)";
  return "var(--ink-2)";
}

function Cascade({
  entry,
  model,
}: {
  entry: TracePoint["entry"];
  model: TraceModel;
}) {
  const span = Math.max(model.durationMs, 1);
  const left = `${Math.max(0, ((entry.at - model.startedAt) / span) * 100)}%`;
  const width = `${Math.max(0, ((entry.durationMs ?? 0) / span) * 100)}%`;
  return (
    <div className="relative h-[30px]">
      <i
        className="absolute top-[12px] h-1.5 min-w-[2px] rounded-[2px]"
        style={{
          left,
          width: entry.durationMs ? width : undefined,
          background: entryColor(entry),
          opacity: entry.durationMs ? 0.8 : 0.6,
        }}
      />
    </div>
  );
}

type RowProps = {
  point: TracePoint;
  model: TraceModel;
  selected: number;
  windowTokens: number;
  onSelect: (index: number) => void;
};

function Row({ point, model, selected, windowTokens, onSelect }: RowProps) {
  const { t } = useTranslation("devtools");
  const locale = currentLocale();
  const entry = point.entry;
  const percent = contextPercent(point.total, windowTokens);
  const later = point.index > selected;
  const cell = "px-2";
  const right = "px-2 text-right tabular-nums";
  const select = () => onSelect(point.index);
  return (
    <tr
      aria-label={t("list.select", { index: point.index })}
      className={cn(
        "cursor-pointer border-b border-line/60 hover:bg-hover/60",
        point.index === selected && "bg-hover text-ink",
        later && "opacity-30",
      )}
      onClick={select}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          select();
        }
      }}
      tabIndex={0}
    >
      <td className={cn(cell, "font-mono text-[11px] text-ink-3")}>
        {point.index}
      </td>
      <td className={cell}>
        <EntryBadge entry={entry} />
      </td>
      <td className={cn(cell, "min-w-0 text-ink")}>
        <div className="flex min-w-0 items-center gap-1.5">
          <ProblemDot severity={severityOf(point)} />
          <span className="truncate">{entryTitle(entry)}</span>
        </div>
      </td>
      <td className={cn(cell, "truncate font-mono text-[11.5px]")}>
        {entrySource(entry)}
      </td>
      <td className={right}>{tokenText(point, locale)}</td>
      <td className={right}>
        <span className="mr-1.5 inline-block h-[5px] w-[34px] overflow-hidden rounded-full bg-line-2 align-middle">
          <i
            className="block h-full rounded-full"
            style={{
              width: `${Math.min(100, Math.max(0, percent))}%`,
              background: gaugeColor(percent),
            }}
          />
        </span>
        {formatPercent(point.total, windowTokens, locale)}
      </td>
      <td className={right}>
        {formatDuration(entry.durationMs, locale) || "—"}
      </td>
      <td className="px-0">
        <Cascade entry={entry} model={model} />
      </td>
    </tr>
  );
}

function MarkRow({ text }: { text: string }) {
  return (
    <tr>
      <td
        colSpan={8}
        className="h-[26px] text-center text-[11.5px] text-ink-3"
        style={{
          backgroundImage:
            "repeating-linear-gradient(135deg, transparent 0 6px, color-mix(in srgb, var(--ink) 3%, transparent) 6px 12px)",
        }}
      >
        {text}
      </td>
    </tr>
  );
}

type ListProps = {
  model: TraceModel;
  selected: number;
  windowTokens: number;
  query: string;
  types: ReadonlySet<DevtoolsEntryType>;
  issuesOnly: boolean;
  onSelect: (index: number) => void;
};

export function DevtoolsList({
  model,
  selected,
  windowTokens,
  query,
  types,
  issuesOnly,
  onSelect,
}: ListProps) {
  const { t } = useTranslation("devtools");
  const needle = query.trim().toLowerCase();
  const rows = useMemo(
    () =>
      model.points.filter((point) =>
        matches(point, { types, issuesOnly }, needle),
      ),
    [model.points, types, issuesOnly, needle],
  );
  const head =
    "sticky top-0 z-[1] border-b border-line bg-panel px-2 py-1.5 text-left text-[11.5px] font-medium whitespace-nowrap text-ink-3";
  const columns = [
    "number",
    "columns.type",
    "columns.entry",
    "columns.source",
    "columns.tokens",
    "columns.context",
    "columns.duration",
    "columns.cascade",
  ] as const;
  const mark = t("list.returnTo", { index: selected });
  let marked = false;
  const body = rows.map((point) => {
    const showMark = !marked && point.index > selected;
    if (showMark) marked = true;
    return (
      <Fragment key={point.index}>
        {showMark ? <MarkRow text={mark} /> : null}
        <Row
          point={point}
          model={model}
          selected={selected}
          windowTokens={windowTokens}
          onSelect={onSelect}
        />
      </Fragment>
    );
  });
  return (
    <div className="min-h-0 overflow-auto border-r border-line">
      <table className="w-full table-fixed border-collapse text-[12.5px]">
        <colgroup>
          <col className="w-[38px]" />
          <col className="w-[84px]" />
          <col />
          <col className="w-[100px]" />
          <col className="w-[96px]" />
          <col className="w-[104px]" />
          <col className="w-[62px]" />
          <col className="w-[20%]" />
        </colgroup>
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column}
                className={cn(
                  head,
                  (column === "columns.tokens" ||
                    column === "columns.context" ||
                    column === "columns.duration") &&
                    "text-right",
                )}
              >
                {t(`list.${column}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={8} className="h-[60px] text-center text-ink-3">
                {t("list.empty")}
              </td>
            </tr>
          ) : (
            body
          )}
        </tbody>
      </table>
    </div>
  );
}
