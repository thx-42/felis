import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { Icon } from "./design-icons.tsx";
import { clock, type Timeline } from "./use-timeline.ts";

/** Play or pause alone, for an animated board; nothing for a still one. */
export function TimelineButton({
  timeline,
  size = 18,
  className = "m-ig",
}: {
  timeline: Timeline;
  size?: number;
  className?: string;
}) {
  const { t } = useTranslation("artifacts");
  if (timeline.count === 0) return null;
  const label = t(timeline.playing ? "design.pause" : "design.play");
  return (
    <button
      type="button"
      className={className}
      aria-label={label}
      title={label}
      onClick={timeline.toggle}
    >
      <Icon name={timeline.playing ? "pause" : "play"} size={size} />
    </button>
  );
}

/** The timeline of an animated board (D-273). */
export function TimelineBar({ timeline }: { timeline: Timeline }) {
  const { t } = useTranslation("artifacts");
  const { count, duration, loop } = timeline;
  if (count === 0) return null;
  const at = Math.min(timeline.t, duration);
  return (
    <div className="m-dftl">
      <TimelineButton timeline={timeline} />
      <button
        type="button"
        className="m-ig"
        aria-label={t("design.restart")}
        title={t("design.restart")}
        onClick={timeline.restart}
      >
        <Icon name="restart" />
      </button>
      <input
        type="range"
        min={0}
        max={duration}
        step="any"
        value={at}
        aria-label={t("design.position")}
        aria-valuetext={clock(at)}
        onChange={(event) => timeline.seek(Number(event.target.value))}
        className="m-tlrange"
        style={{ accentColor: "var(--accent)" }}
      />
      <span
        className="m-mono whitespace-nowrap text-xs tabular-nums"
        style={{ color: "var(--ink-2)" }}
      >
        {clock(at)} / {clock(duration)}
      </span>
      <button
        type="button"
        className="m-bt m-sm"
        aria-pressed={loop}
        onClick={() => timeline.setLoop(!loop)}
      >
        {t("design.loop")}
        <span
          className={cn("m-sw")}
          aria-hidden="true"
          style={{ marginLeft: 6 }}
          {...(loop ? { "aria-checked": "true" } : { "aria-checked": "false" })}
        />
      </button>
    </div>
  );
}
