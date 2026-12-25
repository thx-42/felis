import { type ReactNode, useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Tabs } from "../kit/controls.tsx";
import { Icon } from "../kit/icon.tsx";
import { CardPan } from "./card-pan.tsx";
import {
  AgentsPreview,
  RoomPreview,
  TasksPreview,
  TeamPreview,
} from "./workspace-tour-previews.tsx";

/** One view per thing a workspace brings, each with its own hue. */
const slides = [
  { key: "agents", hue: 160, icon: "team", Preview: AgentsPreview },
  { key: "rooms", hue: 270, icon: "hash", Preview: RoomPreview },
  { key: "tasks", hue: 55, icon: "list", Preview: TasksPreview },
  { key: "team", hue: 305, icon: "ppl", Preview: TeamPreview },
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
      className="grid gap-[13px] sm:grid-cols-2"
    >
      <div className="grid content-center gap-2">
        <h4 className="font-semibold text-[16px] leading-tight">
          {t(`${base}.title`)}
        </h4>
        <p className="text-[14px]!">{t(`${base}.text`)}</p>
        <ul className="m-pts">
          {(["p1", "p2", "p3"] as const).map((point) => (
            <li key={point}>
              <Icon name="ok" />
              {t(`${base}.${point}`)}
            </li>
          ))}
        </ul>
      </div>
      <slide.Preview />
    </div>
  );
}

/** The offer card: it shows one by one what a workspace brings (D-284). */
export function WorkspaceTour({
  title,
  text,
  footer,
}: {
  title: string;
  text: string;
  footer: ReactNode;
}) {
  const { t } = useTranslation("chat");
  const { index, setIndex, setHeld } = useAutoplay(slides.length);
  const panelId = useId();
  const slide = slides[index] ?? slides[0];
  return (
    <CardPan wide icon="home" title={title} text={text} hue={slide.hue}>
      <fieldset
        className="m-0 grid min-w-0 gap-[13px] border-0 p-0"
        onPointerEnter={() => setHeld(true)}
        onPointerLeave={() => setHeld(false)}
        onFocus={() => setHeld(true)}
        onBlur={() => setHeld(false)}
      >
        <Tabs
          label={t("workspaceCard.tour.label")}
          value={slide.key}
          options={slides.map((item) => ({
            id: item.key,
            label: (
              <>
                <Icon name={item.icon} />
                {t(`workspaceCard.tour.${item.key}.tab`)}
              </>
            ),
          }))}
          onChange={(key) =>
            setIndex(slides.findIndex((item) => item.key === key))
          }
        />
        <Slide slide={slide} panelId={panelId} />
      </fieldset>
      <div className="m-cks">{footer}</div>
    </CardPan>
  );
}
