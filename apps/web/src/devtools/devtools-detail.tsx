import type { DevtoolsEntry } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { skin } from "../kit/hue.ts";
import { Icon } from "../kit/icon.tsx";
import { copyText } from "../lib/clipboard.ts";
import { cn } from "../lib/cn.ts";
import { moneyText } from "../settings/usage/format.ts";
import { AskWhy } from "./devtools-ask.tsx";
import { Composition } from "./devtools-composition.tsx";
import { DevtoolsReplay } from "./devtools-replay.tsx";
import { entryTitle, problemText } from "./trace-export.ts";
import { entryHue, type TracePoint } from "./trace-model.ts";
import { formatClock, formatCompact, formatPercent } from "./use-trace.ts";

type Tab = "content" | "context" | "raw";

function rawLabel(entry: DevtoolsEntry): "arguments" | "decision" | "data" {
  if (entry.type === "CALL") return "arguments";
  if (entry.type === "AUTH") return "decision";
  return "data";
}

function RequestNumbers({ point }: { point: TracePoint }) {
  const { t } = useTranslation("devtools");
  const locale = currentLocale();
  const entry = point.entry;
  if (entry.type !== "REQUEST") return null;
  const input = entry.inputTokens ?? point.total;
  const cached =
    entry.cachedInputTokens === null || input <= 0
      ? "—"
      : formatPercent(entry.cachedInputTokens, input, locale);
  return (
    <div className="m-dq">
      <span>
        <b>{formatCompact(input, locale)}</b>
        {t("detail.sent")}
      </span>
      <span>
        <b>{cached}</b>
        {t("detail.cachedShare")}
      </span>
      <span>
        <b>{formatCompact(entry.outputTokens ?? 0, locale)}</b>
        {t("detail.written")}
      </span>
      {entry.costUsd === null || entry.costUsd === undefined ? null : (
        <span>
          <b>{moneyText(entry.costUsd)}</b>
          {t("detail.cost")}
        </span>
      )}
    </div>
  );
}

function ContentTab({
  point,
  points,
  onSelect,
}: {
  point: TracePoint;
  points: readonly TracePoint[];
  onSelect: (index: number) => void;
}) {
  const { t } = useTranslation("devtools");
  const entry = point.entry;
  if (entry.type === "REQUEST") {
    return (
      <>
        <RequestNumbers point={point} />
        <h4>{t("detail.sentToModel")}</h4>
        <Composition
          points={points}
          point={point}
          cached={entry.cachedInputTokens}
          onSelect={onSelect}
        />
      </>
    );
  }
  if (entry.content !== null && entry.content !== "") {
    return (
      <>
        <pre className="m-cdx">{entry.content}</pre>
        {entry.type === "THINK" ? (
          <p className="m-hint2" style={{ textAlign: "left" }}>
            {t("detail.thinkNote")}
          </p>
        ) : null}
      </>
    );
  }
  if (entry.raw !== null && entry.raw !== undefined) {
    return (
      <>
        <h4>{t(`detail.${rawLabel(entry)}`)}</h4>
        <pre className="m-cdx">{JSON.stringify(entry.raw, null, 2)}</pre>
      </>
    );
  }
  return (
    <p className="m-hint2" style={{ textAlign: "left" }}>
      {t("detail.empty")}
    </p>
  );
}

function Copied({ feedback }: { feedback: CopyFeedback | undefined }) {
  if (feedback === undefined) return null;
  return (
    <span
      role={feedback.error ? "alert" : "status"}
      className={cn("m-hint2", feedback.error && "m-err-text")}
    >
      {feedback.text}
    </span>
  );
}

type CopyFeedback = { error: boolean; text: string };

function copyValue(tab: Tab, entry: DevtoolsEntry): string {
  if (tab === "raw") return JSON.stringify(entry.raw, null, 2) ?? "null";
  if (entry.content !== null) return entry.content;
  if (entry.raw !== null && entry.raw !== undefined) {
    return JSON.stringify(entry.raw, null, 2);
  }
  return "";
}

function Header({
  points,
  selected,
  onSelect,
}: {
  points: readonly TracePoint[];
  selected: number;
  onSelect: (index: number) => void;
}) {
  const { t } = useTranslation("devtools");
  const locale = currentLocale();
  const point = points[selected];
  if (point === undefined) return null;
  const entry = point.entry;
  const prev = points[selected - 1];
  const next = points[selected + 1];
  return (
    <div className="m-flx m-dhd" style={skin({ h: entryHue(entry) })}>
      <span className="m-gr">
        <small>
          {t("detail.position", {
            type: t(`entryTypes.${entry.type}`),
            index: selected + 1,
            total: points.length,
            time: formatClock(entry.at, locale),
          })}
        </small>
        <b>{entryTitle(entry, locale)}</b>
      </span>
      <button
        type="button"
        className="m-ig"
        aria-label={t("timeline.prev")}
        title={t("timeline.prev")}
        disabled={prev === undefined}
        onClick={() => prev !== undefined && onSelect(prev.index)}
      >
        <Icon name="left" />
      </button>
      <button
        type="button"
        className="m-ig"
        aria-label={t("timeline.next")}
        title={t("timeline.next")}
        disabled={next === undefined}
        onClick={() => next !== undefined && onSelect(next.index)}
      >
        <Icon name="go" />
      </button>
    </div>
  );
}

function Body({
  tab,
  point,
  points,
  onSelect,
}: {
  tab: Tab;
  point: TracePoint;
  points: readonly TracePoint[];
  onSelect: (index: number) => void;
}) {
  const { t } = useTranslation("devtools");
  if (tab === "raw") {
    return (
      <pre className="m-cdx">
        {JSON.stringify(point.entry.raw, null, 2) ?? "null"}
      </pre>
    );
  }
  if (tab === "context") {
    return (
      <>
        <h4>{t("detail.pieces", { count: point.alive.length })}</h4>
        <Composition points={points} point={point} onSelect={onSelect} />
      </>
    );
  }
  return <ContentTab point={point} points={points} onSelect={onSelect} />;
}

export function DevtoolsDetail({
  points,
  selected,
  onSelect,
  threadId,
  workspaceId,
}: {
  points: readonly TracePoint[];
  selected: number;
  onSelect: (index: number) => void;
  threadId: string;
  workspaceId: string;
}) {
  const { t } = useTranslation("devtools");
  const [tab, setTab] = useState<Tab>("content");
  const [feedback, setFeedback] = useState<CopyFeedback | undefined>(undefined);
  const point = points[selected];
  if (point === undefined) return null;
  const entry = point.entry;
  const tabs: Tab[] = ["content", "context", "raw"];
  async function copy(): Promise<void> {
    const result = await copyText(copyValue(tab, entry));
    setFeedback(
      result.ok
        ? { error: false, text: t("detail.copied") }
        : { error: true, text: result.error },
    );
  }
  return (
    <div className="m-ddt">
      <Header points={points} selected={selected} onSelect={onSelect} />
      {point.issues.length === 0 ? null : (
        <div
          role={
            point.issues.some((issue) => issue.severity === "error")
              ? "alert"
              : "note"
          }
          className="m-pan m-rfs"
        >
          {point.issues.map((issue) => (
            <b key={`${issue.code}-${issue.value ?? issue.detail ?? ""}`}>
              {problemText(issue)}
            </b>
          ))}
          <AskWhy point={point} />
        </div>
      )}
      <div className="m-flx m-dtabs">
        <span
          className="m-sgm"
          role="tablist"
          aria-label={t("detail.tabsLabel")}
        >
          {tabs.map((name) => (
            <button
              key={name}
              type="button"
              role="tab"
              aria-selected={tab === name}
              className={cn(tab === name && "m-on")}
              onClick={() => setTab(name)}
            >
              {t(`detail.tabs.${name}`)}
            </button>
          ))}
        </span>
        <span className="m-gr" />
        <Copied feedback={feedback} />
        <button type="button" className="m-bt m-sm" onClick={() => void copy()}>
          {t("detail.copy")}
        </button>
      </div>
      <div className="m-dbd">
        <Body tab={tab} point={point} points={points} onSelect={onSelect} />
        {entry.type === "REQUEST" ? (
          <DevtoolsReplay
            threadId={threadId}
            workspaceId={workspaceId}
            entry={entry}
          />
        ) : null}
      </div>
    </div>
  );
}
