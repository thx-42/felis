import type {
  LiveRun,
  DevtoolsLive as LiveSnapshot,
  Locale,
} from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { cn } from "../lib/cn.ts";
import { DevtoolsLiveFlow } from "./devtools-live-flow.tsx";
import { DevtoolsLiveSide } from "./devtools-live-side.tsx";
import { elapsedSeconds, phaseKey, pickRun } from "./live-model.ts";
import { useNow, useSpeed } from "./use-live.ts";
import { formatClock } from "./use-trace.ts";

const tints = [
  "var(--c-messages)",
  "var(--c-tools)",
  "var(--c-context)",
  "var(--c-images)",
  "var(--c-results)",
  "var(--c-agent)",
];

function agentHandle(agent: string): string {
  return agent.startsWith("@") ? agent : `@${agent}`;
}

function agentInitial(handle: string): string {
  return (handle.replace(/^@/, "").charAt(0) || "?").toUpperCase();
}

function agentTint(handle: string): string {
  let hash = 0;
  for (const char of handle) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return tints[Math.abs(hash) % tints.length] ?? "var(--c-messages)";
}

function RunRow({
  run,
  selected,
  now,
  locale,
  onSelect,
}: {
  run: LiveRun;
  selected: boolean;
  now: number;
  locale: Locale;
  onSelect: (runId: string) => void;
}) {
  const { t } = useTranslation("devtools");
  const handle = agentHandle(run.agent);
  const phase = t(`live.phases.${phaseKey(run)}`);
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={() => onSelect(run.runId)}
      className={cn(
        "grid w-full grid-cols-[30px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-[var(--r-sm)] border px-2 py-2 text-left text-ink hover:bg-hover",
        selected ? "border-line-2 bg-hover" : "border-transparent",
      )}
    >
      <span
        className="grid size-[30px] place-items-center rounded-[9px] text-[13px] font-semibold"
        style={{ background: agentTint(handle), color: "var(--bg)" }}
      >
        {agentInitial(handle)}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-[13.5px] font-medium">{handle}</span>
        <span className="truncate text-xs text-ink-3">{phase}</span>
        <span className="truncate text-xs text-ink-3">
          {run.title}
          {run.channel === null ? null : ` · #${run.channel}`}
        </span>
      </span>
      <span className="font-mono text-[11.5px] text-ink-2 tabular-nums">
        {elapsedSeconds(run.startedAt, now, locale)}
      </span>
    </button>
  );
}

function RunList({
  runs,
  selectedId,
  now,
  onSelect,
}: {
  runs: LiveRun[];
  selectedId: string;
  now: number;
  onSelect: (runId: string) => void;
}) {
  const { t } = useTranslation("devtools");
  const locale = currentLocale();
  return (
    <nav
      aria-label={t("live.running")}
      className="flex min-h-0 flex-col gap-1 overflow-auto border-r border-line p-2"
    >
      <div className="eyebrow px-2 pt-2 pb-1.5 tracking-wider uppercase">
        {t("live.running")}
      </div>
      {runs.map((run) => (
        <RunRow
          key={run.runId}
          run={run}
          selected={run.runId === selectedId}
          now={now}
          locale={locale}
          onSelect={onSelect}
        />
      ))}
    </nav>
  );
}

function EmptyState({ last }: { last: LiveSnapshot["last"] | null }) {
  const { t } = useTranslation("devtools");
  const locale = currentLocale();
  const time = last === null ? "" : formatClock(last.endedAt, locale);
  return (
    <div className="grid flex-1 place-items-center p-10 text-center text-ink-3">
      <div>
        <p className="mb-1.5 text-[15px] font-medium text-ink">
          {t("live.empty")}
        </p>
        <p>{t("live.emptyHint")}</p>
        {last === null ? null : (
          <p className="mt-4 inline-flex items-center gap-2.5 rounded-[var(--r)] border border-line bg-surface px-3 py-2 text-[12.5px]">
            <span className="size-[7px] rounded-full bg-ink-3" />
            {t("live.last", {
              agent: agentHandle(last.agent),
              step: last.step,
              time,
              title: last.title,
            })}
          </p>
        )}
      </div>
    </div>
  );
}

export function DevtoolsLive({
  live,
  failed,
  threadId,
  onOpenHistory,
}: {
  live: LiveSnapshot | undefined;
  failed: boolean;
  threadId: string;
  onOpenHistory: () => void;
}) {
  const { t } = useTranslation("devtools");
  const [selected, setSelected] = useState<string | null>(null);
  const now = useNow();
  const runs = live?.runs ?? [];
  const run = pickRun(runs, selected);
  const samples = useSpeed(run);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {failed ? (
        <p
          role="alert"
          className="flex-none border-b border-line bg-raised px-4 py-1.5 text-xs text-ink-3"
        >
          {t("live.error")}
        </p>
      ) : null}
      {run === undefined ? (
        <EmptyState last={live?.last ?? null} />
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-[280px_minmax(0,1fr)_320px] max-[1100px]:grid-cols-[220px_minmax(0,1fr)]">
          <RunList
            runs={runs}
            selectedId={run.runId}
            now={now}
            onSelect={setSelected}
          />
          <DevtoolsLiveFlow key={run.runId} run={run} now={now} />
          <DevtoolsLiveSide
            run={run}
            samples={samples}
            threadId={threadId}
            onOpenHistory={onOpenHistory}
          />
        </div>
      )}
    </div>
  );
}
