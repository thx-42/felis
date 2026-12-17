import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useId,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { icons } from "../manage/icons.ts";
import { Card } from "../ui/card.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { TasksPreview, TeamPreview } from "./workspace-tour-board.tsx";
import { AgentsPreview, RoomPreview } from "./workspace-tour-previews.tsx";

/** One view per thing a workspace brings, each with its own muted colour. */
const slides = [
  {
    key: "agents",
    rgb: "109 191 155",
    icon: icons.principal,
    Preview: AgentsPreview,
  },
  {
    key: "rooms",
    rgb: "141 157 224",
    icon: icons.everyone,
    Preview: RoomPreview,
  },
  {
    key: "tasks",
    rgb: "224 145 94",
    icon: "M4 4h16v16H4zM8 12l3 3 5-6",
    Preview: TasksPreview,
  },
  { key: "team", rgb: "180 159 222", icon: icons.team, Preview: TeamPreview },
] as const;

const period = 6000;

function reducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
  );
}

/** Moves to the next view every few seconds, unless the reader is on the card. */
function useAutoplay(count: number) {
  const [index, setIndex] = useState(0);
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (held || reducedMotion()) return;
    const timer = window.setInterval(
      () => setIndex((current) => (current + 1) % count),
      period,
    );
    return () => window.clearInterval(timer);
  }, [held, count]);
  return { index, setIndex, setHeld };
}

function Slide({
  slide,
  panelId,
}: {
  slide: (typeof slides)[number];
  panelId: string;
}) {
  const { t } = useTranslation("chat");
  const base = `workspaceCard.tour.${slide.key}` as const;
  return (
    <div
      id={panelId}
      role="tabpanel"
      className="flex flex-col gap-5 sm:min-h-[240px] sm:flex-row sm:items-center"
    >
      <div className="min-w-0 flex-1">
        <p className="m-0 flex items-center gap-1.5 text-xs font-semibold text-[var(--tour-ink)]">
          <LineIcon d={slide.icon} className="size-3.5" />
          {t(`${base}.tab`)}
        </p>
        <h3 className="mt-2 text-[17px] leading-tight font-semibold tracking-[-0.01em]">
          {t(`${base}.title`)}
        </h3>
        <p className="t2 mt-1.5 text-[13px] leading-[1.45]">
          {t(`${base}.text`)}
        </p>
        <ul className="m-0 mt-3 flex list-none flex-col gap-1.5 p-0">
          {(["p1", "p2", "p3"] as const).map((point) => (
            <li
              key={point}
              className="flex items-start gap-2 text-[12.5px] leading-[1.4]"
            >
              <LineIcon
                d={icons.check}
                className="mt-0.5 size-3.5 flex-none text-[var(--tour-ink)]"
              />
              <span>{t(`${base}.${point}`)}</span>
            </li>
          ))}
        </ul>
      </div>
      <slide.Preview />
    </div>
  );
}

/** The offer card: tinted with the colour of the view it shows (D-284). */
export function WorkspaceTour({
  header,
  footer,
}: {
  header: ReactNode;
  footer: ReactNode;
}) {
  const { t } = useTranslation("chat");
  const { index, setIndex, setHeld } = useAutoplay(slides.length);
  const panelId = useId();
  const slide = slides[index] ?? slides[0];
  const tint = {
    "--tour": slide.rgb,
    "--tour-ink": `color-mix(in oklab, rgb(${slide.rgb}) 80%, var(--ink))`,
    "--fade": `rgb(${slide.rgb})`,
    borderColor: `rgb(${slide.rgb} / 0.26)`,
    background: `linear-gradient(135deg, rgb(${slide.rgb} / 0.14), rgb(${slide.rgb} / 0.04) 55%, rgb(${slide.rgb} / 0.02)), var(--surface)`,
  } as CSSProperties;
  return (
    <Card
      className="relative mt-2 flex max-w-2xl flex-col overflow-hidden p-5 transition-[background,border-color] duration-300 motion-reduce:transition-none"
      style={tint}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <span aria-hidden="true" className="fade fade-down long o-15" />
      <div className="relative flex flex-col gap-4">
        {header}
        <Slide slide={slide} panelId={panelId} />
        <div
          role="tablist"
          aria-label={t("workspaceCard.tour.label")}
          className="flex flex-wrap justify-center gap-1"
        >
          {slides.map((item, n) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={n === index}
              aria-controls={panelId}
              onClick={() => setIndex(n)}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-sm border border-transparent px-3 text-[12.5px] font-medium text-ink-3 transition-colors hover:bg-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                n === index &&
                  "border-[rgb(var(--tour)/0.3)] bg-[rgb(var(--tour)/0.16)] text-[var(--tour-ink)] hover:bg-[rgb(var(--tour)/0.16)] hover:text-[var(--tour-ink)]",
              )}
            >
              <LineIcon d={item.icon} className="size-3.5" />
              {t(`workspaceCard.tour.${item.key}.tab`)}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 border-t border-[rgb(var(--tour)/0.26)] pt-4">
          {footer}
        </div>
      </div>
    </Card>
  );
}
