import type { WorkflowRunView } from "@felis/shared";
import { type KeyboardEvent, type PointerEvent, useRef } from "react";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { skin } from "../kit/hue.ts";
import { cn } from "../lib/cn.ts";
import { runMomentLabel, statusHue } from "./run-labels.ts";
import { describeCron, formatClock, setTime } from "./schedule-phrase.ts";

export type RailSchedule = { cron: string; onChange: (cron: string) => void };

const hourTicks = Array.from({ length: 24 }, (_, entry) => `hour-${entry}`);

const keyMoves: Record<string, number> = {
  ArrowLeft: -1,
  ArrowDown: -1,
  ArrowRight: 1,
  ArrowUp: 1,
  PageDown: -6,
  PageUp: 6,
};

function hourFromKey(key: string): number | "home" | "end" | undefined {
  if (key === "Home") return "home";
  if (key === "End") return "end";
  return keyMoves[key];
}

function hourAtPointer(track: HTMLElement | null, clientX: number) {
  const box = track?.getBoundingClientRect();
  if (box === undefined || box.width <= 0) return undefined;
  const ratio = (clientX - box.left) / box.width;
  return Math.max(0, Math.min(23, Math.floor(ratio * 24)));
}

function HourTrack({
  hour,
  onChange,
  label,
  clock,
}: {
  hour: number;
  onChange: (hour: number) => void;
  label: string;
  clock: string;
}) {
  const track = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const fromPointer = (clientX: number) => {
    const next = hourAtPointer(track.current, clientX);
    if (next !== undefined) onChange(next);
  };
  const keyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const move = hourFromKey(event.key);
    if (move === undefined) return;
    event.preventDefault();
    onChange(move === "home" ? 0 : move === "end" ? 23 : hour + move);
  };
  const down = (event: PointerEvent<HTMLDivElement>) => {
    dragging.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    fromPointer(event.clientX);
  };
  const up = (event: PointerEvent<HTMLDivElement>) => {
    dragging.current = false;
    event.currentTarget.releasePointerCapture(event.pointerId);
  };
  return (
    <div
      ref={track}
      className="m-grn wf-hour-track"
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={23}
      aria-valuenow={hour}
      aria-valuetext={clock}
      onPointerDown={down}
      onPointerMove={(event) => {
        if (dragging.current) fromPointer(event.clientX);
      }}
      onPointerUp={up}
      onPointerCancel={() => {
        dragging.current = false;
      }}
      onKeyDown={keyDown}
    >
      {hourTicks.map((tick, entry) => (
        <s
          key={tick}
          aria-hidden="true"
          className={entry === hour ? "m-on" : entry < hour ? "m-f" : undefined}
        />
      ))}
      <i
        className="wf-hour-pin"
        aria-hidden="true"
        style={{ left: `${((hour + 0.5) / 24) * 100}%` }}
      />
    </div>
  );
}

/** Dragging the next-time pin moves the schedule's hour; arrows do it too. */
function HourRail({ schedule }: { schedule: RailSchedule }) {
  const { t, i18n } = useTranslation("workflows");
  const language = i18n.resolvedLanguage ?? i18n.language;
  const described = describeCron(schedule.cron);
  const timed =
    described.kind === "daily" ||
    described.kind === "weekdays" ||
    described.kind === "weekly" ||
    described.kind === "monthly";
  if (!timed) return null;
  const { hour, minute } = described;
  const clock = formatClock(hour, minute, t, language);
  const setHour = (next: number) => {
    const hourNext = Math.max(0, Math.min(23, Math.trunc(next)));
    if (hourNext !== hour) {
      schedule.onChange(setTime(schedule.cron, hourNext, minute));
    }
  };
  return (
    <div className="wf-hour">
      <div className="m-tml">
        <b>{t("rail.next", { time: clock })}</b>
        <span>{t("rail.timeHint")}</span>
      </div>
      <HourTrack
        hour={hour}
        onChange={setHour}
        label={t("rail.timeLabel")}
        clock={clock}
      />
    </div>
  );
}

function RunRail({
  ordered,
  selectedIndex,
  atLatest,
  onSelect,
  onLatest,
}: {
  ordered: readonly WorkflowRunView[];
  selectedIndex: number;
  atLatest: boolean;
  onSelect: (id: string) => void;
  onLatest: () => void;
}) {
  const { t } = useTranslation("workflows");
  const locale = currentLocale();
  const current = ordered[selectedIndex] ?? ordered[ordered.length - 1];
  if (current === undefined) return null;
  return (
    <>
      <div className="m-tml">
        <b>{runMomentLabel(current, locale, t)}</b>
        {atLatest ? (
          <span>{t("rail.hint")}</span>
        ) : (
          <button type="button" onClick={onLatest}>
            {t("rail.now")}
          </button>
        )}
      </div>
      <fieldset className="m-grn wf-rail-group">
        <legend className="sr-only">{t("rail.label")}</legend>
        {ordered.map((run, index) => {
          const bars = Array.from(
            { length: Math.max(1, Math.min(8, run.steps.length)) },
            (_, bar) => `${run.id}-bar-${bar}`,
          );
          return (
            <button
              key={run.id}
              type="button"
              className={cn(
                index === selectedIndex && "m-on",
                index < selectedIndex && "m-f",
              )}
              style={skin({ h: statusHue(run.status) })}
              aria-label={runMomentLabel(run, locale, t)}
              aria-pressed={index === selectedIndex}
              onClick={() => onSelect(run.id)}
            >
              {bars.map((bar) => (
                <s key={bar} />
              ))}
            </button>
          );
        })}
      </fieldset>
    </>
  );
}

/** The past runs as a rail: the further left, the older; the one shown is lit. */
export function TimeRail({
  runs,
  selectedRunId,
  onSelect,
  onLatest,
  schedule,
}: {
  runs: readonly WorkflowRunView[];
  selectedRunId: string | undefined;
  onSelect: (id: string) => void;
  onLatest: () => void;
  schedule?: RailSchedule | undefined;
}) {
  const { t } = useTranslation("workflows");
  const ordered = [...runs].reverse();
  const latest = ordered[ordered.length - 1];
  const selectedId = selectedRunId ?? latest?.id;
  const selectedIndex = ordered.findIndex((run) => run.id === selectedId);
  return (
    <div className="wf-rail">
      {runs.length === 0 ? (
        <div className="m-tml">
          <b>{t("rail.empty")}</b>
        </div>
      ) : (
        <RunRail
          ordered={ordered}
          selectedIndex={selectedIndex}
          atLatest={
            ordered[selectedIndex] === undefined ||
            ordered[selectedIndex].id === latest?.id
          }
          onSelect={onSelect}
          onLatest={onLatest}
        />
      )}
      {schedule === undefined ? null : <HourRail schedule={schedule} />}
    </div>
  );
}
