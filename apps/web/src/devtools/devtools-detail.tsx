import { contextCategories, type DevtoolsEntry } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { cn } from "../lib/cn.ts";
import { LineIcon } from "../ui/line-icon.tsx";
import { EntryBadge } from "./entry-badge.tsx";
import { entryTitle, problemText } from "./trace-export.ts";
import {
  categoryColors,
  type TracePoint,
  type TraceProblem,
} from "./trace-model.ts";
import {
  contextPercent,
  formatClock,
  formatCompact,
  formatDuration,
  formatNumber,
  formatPercent,
} from "./use-trace.ts";

type Tab = "content" | "context" | "raw";

const warnIcon = "M12 3 2 20h20zM12 10v4M12 17h.01";
const preClass =
  "whitespace-pre-wrap break-words rounded-[var(--r-sm)] border border-line bg-surface p-3 font-mono text-[12.5px] leading-[1.55] text-ink-2";

function Problems({ issues }: { issues: readonly TraceProblem[] }) {
  return (
    <>
      {issues.map((issue) => (
        <div
          key={`${issue.code}-${issue.value ?? issue.detail ?? ""}`}
          role={issue.severity === "error" ? "alert" : "note"}
          className={cn(
            "flex items-start gap-2.5 rounded-[var(--r-sm)] border px-3 py-2.5 text-[13px] text-ink-2",
            issue.severity === "error"
              ? "border-danger/40 bg-danger/[.07]"
              : "border-warn/35 bg-warn/[.06]",
          )}
        >
          <LineIcon
            d={warnIcon}
            className={cn(
              "mt-px size-4 flex-none",
              issue.severity === "error" ? "text-danger" : "text-warn",
            )}
          />
          <div>{problemText(issue)}</div>
        </div>
      ))}
    </>
  );
}

type RequestEntry = Extract<DevtoolsEntry, { type: "REQUEST" }>;

function Composition({ entry, total }: { entry: RequestEntry; total: number }) {
  const { t } = useTranslation("devtools");
  const locale = currentLocale();
  const width = (category: (typeof contextCategories)[number]) =>
    `${total > 0 ? ((entry.composition[category] ?? 0) / total) * 100 : 0}%`;
  return (
    <div>
      <div className="eyebrow mb-2">
        {t("detail.composition", {
          tokens: formatNumber(total, locale),
          cached: formatNumber(entry.cachedInputTokens ?? 0, locale),
        })}
      </div>
      <div className="flex h-2.5 overflow-hidden rounded-full bg-line-2">
        {contextCategories.map((category) => (
          <i
            key={category}
            style={{
              width: width(category),
              background: categoryColors[category],
            }}
          />
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3.5 gap-y-1.5 text-xs text-ink-3">
        {contextCategories.map((category) => (
          <span key={category}>
            <i
              className="mr-1 inline-block size-2.5 rounded-[3px] align-[-1px]"
              style={{ background: categoryColors[category] }}
            />
            {t(`categories.${category}`)}{" "}
            {formatCompact(entry.composition[category] ?? 0, locale)}
          </span>
        ))}
      </div>
    </div>
  );
}

function Meta({
  point,
  windowTokens,
}: {
  point: TracePoint;
  windowTokens: number;
}) {
  const { t } = useTranslation("devtools");
  const locale = currentLocale();
  const entry = point.entry;
  const request = entry.type === "REQUEST";
  const input = request ? (entry.inputTokens ?? point.total) : 0;
  const output = request ? (entry.outputTokens ?? 0) : 0;
  const tiles: [string, string][] = [
    [t("detail.time"), formatClock(entry.at, locale)],
    request
      ? [
          t("detail.inputOutput"),
          `${formatNumber(input, locale)} → ${formatNumber(output, locale)}`,
        ]
      : [
          t("detail.tokens"),
          entry.tokens === null ? "—" : formatNumber(entry.tokens, locale),
        ],
    [t("detail.duration"), formatDuration(entry.durationMs, locale) || "—"],
    [
      t("detail.contextAfter"),
      `${formatCompact(point.total, locale)} · ${formatPercent(point.total, windowTokens, locale)}`,
    ],
  ];
  return (
    <dl className="grid grid-cols-4 gap-px overflow-hidden rounded-[var(--r-sm)] border border-line bg-line">
      {tiles.map(([label, value]) => (
        <div
          key={label}
          className="flex flex-col gap-0.5 bg-surface px-2.5 py-2"
        >
          <dt className="eyebrow text-[11px]">{label}</dt>
          <dd className="num text-[14px]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function rawLabel(entry: DevtoolsEntry): "arguments" | "decision" | "data" {
  if (entry.type === "CALL") return "arguments";
  if (entry.type === "AUTH") return "decision";
  return "data";
}

function ContentTab({ point }: { point: TracePoint }) {
  const { t } = useTranslation("devtools");
  const entry = point.entry;
  const hasContent = entry.content !== null && entry.content !== "";
  const hasRaw = entry.raw !== null && entry.raw !== undefined;
  return (
    <>
      <Problems issues={point.issues} />
      {entry.type === "REQUEST" ? (
        <Composition entry={entry} total={point.total} />
      ) : null}
      {hasContent ? (
        <div>
          <div className="eyebrow mb-2">{t("detail.content")}</div>
          <pre className={preClass}>{entry.content}</pre>
        </div>
      ) : hasRaw ? (
        <div>
          <div className="eyebrow mb-2">{t(`detail.${rawLabel(entry)}`)}</div>
          <pre className={preClass}>{JSON.stringify(entry.raw, null, 2)}</pre>
        </div>
      ) : entry.type === "REQUEST" || entry.type === "THINK" ? null : (
        <p className="text-xs text-ink-3">{t("detail.empty")}</p>
      )}
      {entry.type === "THINK" ? (
        <p className="text-xs text-ink-3">{t("detail.thinkNote")}</p>
      ) : null}
    </>
  );
}

function AliveList({
  point,
  points,
  onSelect,
}: {
  point: TracePoint;
  points: readonly TracePoint[];
  onSelect: (index: number) => void;
}) {
  const { t } = useTranslation("devtools");
  const locale = currentLocale();
  if (point.alive.length === 0) {
    return <p className="text-xs text-ink-3">{t("detail.aliveEmpty")}</p>;
  }
  return (
    <div className="flex flex-col">
      {point.alive.map((piece) => {
        const source = points[piece.index];
        if (source === undefined) return null;
        return (
          <button
            key={`${piece.index}-${piece.category}`}
            type="button"
            className="flex min-h-8 items-center gap-2 rounded-[10px] px-2 py-1 text-left text-[12.5px] hover:bg-hover"
            onClick={() => onSelect(piece.index)}
          >
            <EntryBadge entry={source.entry} />
            <span className="truncate">{entryTitle(source.entry)}</span>
            <span className="ml-auto font-medium text-ink-2 tabular-nums">
              {formatCompact(piece.tokens, locale)}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function ContextTab({
  point,
  points,
  windowTokens,
  onSelect,
}: {
  point: TracePoint;
  points: readonly TracePoint[];
  windowTokens: number;
  onSelect: (index: number) => void;
}) {
  const { t } = useTranslation("devtools");
  const locale = currentLocale();
  const width = (category: (typeof contextCategories)[number]) =>
    `${Math.max(0, contextPercent(point.composition[category], windowTokens))}%`;
  return (
    <>
      <div>
        <div className="flex items-baseline gap-2">
          <span className="num text-[22px]">
            {formatCompact(point.total, locale)}
          </span>
          <span className="text-ink-3">
            / {formatCompact(windowTokens, locale)} ·{" "}
            {formatPercent(point.total, windowTokens, locale)}
          </span>
        </div>
        <div className="mt-2 flex h-2.5 overflow-hidden rounded-full bg-line-2">
          {contextCategories.map((category) => (
            <i
              key={category}
              style={{
                width: width(category),
                background: categoryColors[category],
              }}
            />
          ))}
        </div>
      </div>
      <div>
        <div className="eyebrow mb-1.5">
          {t("detail.alive", {
            count: point.alive.length,
            pieces: formatNumber(point.alive.length, locale),
          })}
        </div>
        <AliveList point={point} points={points} onSelect={onSelect} />
      </div>
    </>
  );
}

function DetailBody({
  tab,
  point,
  points,
  windowTokens,
  onSelect,
}: {
  tab: Tab;
  point: TracePoint;
  points: readonly TracePoint[];
  windowTokens: number;
  onSelect: (index: number) => void;
}) {
  if (tab === "raw") {
    return (
      <pre className={preClass}>
        {JSON.stringify(point.entry.raw, null, 2) ?? "null"}
      </pre>
    );
  }
  if (tab === "context") {
    return (
      <ContextTab
        point={point}
        points={points}
        windowTokens={windowTokens}
        onSelect={onSelect}
      />
    );
  }
  return <ContentTab point={point} />;
}

export function DevtoolsDetail({
  points,
  selected,
  windowTokens,
  onSelect,
}: {
  points: readonly TracePoint[];
  selected: number;
  windowTokens: number;
  onSelect: (index: number) => void;
}) {
  const { t } = useTranslation("devtools");
  const [tab, setTab] = useState<Tab>("content");
  const point = points[selected];
  if (point === undefined) return null;
  const tabs: Tab[] = ["content", "context", "raw"];
  const labels: Record<Tab, string> = {
    content: t("detail.tabs.content"),
    context: t("detail.tabs.context"),
    raw: t("detail.tabs.raw"),
  };
  return (
    <div className="flex min-h-0 flex-col bg-bg">
      <div className="flex items-center gap-2.5 px-4 pt-3">
        <EntryBadge entry={point.entry} />
        <div className="truncate text-[14.5px] font-semibold">
          {entryTitle(point.entry)}
        </div>
      </div>
      <div className="flex gap-0.5 border-b border-line px-3 pt-2">
        {tabs.map((name) => (
          <button
            key={name}
            type="button"
            className={cn(
              "mb-[-1px] h-8 border-b-2 bg-transparent px-2.5 text-[13px] font-medium",
              tab === name
                ? "border-ink text-ink"
                : "border-transparent text-ink-3",
            )}
            onClick={() => setTab(name)}
          >
            {labels[name]}
          </button>
        ))}
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-4">
        <Meta point={point} windowTokens={windowTokens} />
        <DetailBody
          tab={tab}
          point={point}
          points={points}
          windowTokens={windowTokens}
          onSelect={onSelect}
        />
      </div>
    </div>
  );
}
