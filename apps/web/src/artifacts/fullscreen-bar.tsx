import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { Icon } from "./design-icons.tsx";
import { useBoardKeys } from "./fullscreen-hooks.ts";
import { TimelineBar } from "./timeline-bar.tsx";
import { useTimeline } from "./use-timeline.ts";

/** The board's timeline: it plays as soon as the board says it moves. */
function Transport({ frame }: { frame: () => Window | null }) {
  const timeline = useTimeline(frame);
  const animated = timeline.count > 0;
  const { play, toggle } = timeline;
  const started = useRef(false);
  useEffect(() => {
    if (!animated || started.current) return;
    started.current = true;
    play();
  }, [animated, play]);
  useBoardKeys(animated ? { playPause: toggle } : {});
  return <TimelineBar timeline={timeline} />;
}

function Arrow({
  name,
  label,
  disabled,
  onClick,
}: {
  name: "previous" | "next";
  label: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="icon-btn disabled:opacity-40"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={name} />
    </button>
  );
}

/**
 * Over the board, at the bottom: where one is, the way to the other boards,
 * the timeline and the way out. It fades while the pointer rests.
 */
export function FullscreenBar({
  file,
  title,
  index,
  total,
  awake,
  frame,
  onStep,
  onLeave,
}: {
  file: string;
  title: string;
  index: number;
  total: number;
  awake: boolean;
  frame: () => Window | null;
  onStep: (by: -1 | 1) => void;
  onLeave: () => void;
}) {
  const { t } = useTranslation("artifacts");
  return (
    <div
      role="toolbar"
      aria-label={title}
      // A click must not leave the focus on a button: Space would press it
      // again instead of playing or pausing.
      onMouseDown={(event) => {
        const target = event.target as Element;
        if (target.closest("button")) event.preventDefault();
      }}
      className={cn(
        "pop absolute inset-x-4 bottom-4 mx-auto flex w-fit max-w-[calc(100%-2rem)] flex-wrap items-center justify-center gap-2 rounded-md px-3 py-2 transition-opacity duration-(--dur) focus-within:opacity-100 hover:opacity-100 pointer-coarse:opacity-100",
        !awake && "opacity-0",
      )}
    >
      <span className="max-w-56 truncate text-sm font-semibold">{title}</span>
      <Arrow
        name="previous"
        label={t("design.previousBoard")}
        disabled={index <= 0}
        onClick={() => onStep(-1)}
      />
      <span className="num t2 whitespace-nowrap text-xs">
        {index + 1} / {total}
      </span>
      <Arrow
        name="next"
        label={t("design.nextBoard")}
        disabled={index >= total - 1}
        onClick={() => onStep(1)}
      />
      <Transport key={file} frame={frame} />
      <button type="button" className="btn btn-sm" onClick={onLeave}>
        <Icon name="shrink" size={15} />
        {t("design.leaveFullscreen")}
      </button>
    </div>
  );
}
