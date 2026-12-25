import type { DesignToken } from "@felis/shared";
import type {
  CSSProperties,
  KeyboardEvent,
  PointerEvent,
  RefObject,
} from "react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Switch } from "../kit/controls.tsx";
import {
  clamp01,
  type Mood,
  moodTokens,
  motionChanges,
  motionOn,
  readMood,
  spaceChanges,
  spaceValue,
} from "./mood-model.ts";
import type { DesignOps } from "./use-design-ops.ts";

const grains = Array.from({ length: 144 }, (_, index) => index);
const arrows: Record<string, [number, number]> = {
  ArrowLeft: [-0.08, 0],
  ArrowRight: [0.08, 0],
  ArrowUp: [0, -0.08],
  ArrowDown: [0, 0.08],
};

function pointOf(
  event: PointerEvent<HTMLDivElement>,
  pad: HTMLDivElement | null,
): Mood {
  const box = pad?.getBoundingClientRect();
  if (!box || box.width === 0 || box.height === 0) return { x: 0.5, y: 0.5 };
  return {
    x: clamp01((event.clientX - box.left) / box.width),
    y: clamp01((event.clientY - box.top) / box.height),
  };
}

function usePadGesture(
  pad: RefObject<HTMLDivElement | null>,
  editable: boolean,
  onMove: (mood: Mood) => void,
  onCommit: (mood: Mood) => void,
) {
  const dragging = useRef(false);
  return {
    onPointerDown(event: PointerEvent<HTMLDivElement>) {
      if (!editable) return;
      dragging.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      onMove(pointOf(event, pad.current));
    },
    onPointerMove(event: PointerEvent<HTMLDivElement>) {
      if (dragging.current) onMove(pointOf(event, pad.current));
    },
    onPointerUp(event: PointerEvent<HTMLDivElement>) {
      if (!dragging.current) return;
      dragging.current = false;
      onCommit(pointOf(event, pad.current));
    },
    onPointerCancel() {
      dragging.current = false;
    },
  };
}

function Pad({
  mood,
  editable,
  onMove,
  onCommit,
}: {
  mood: Mood;
  editable: boolean;
  onMove: (mood: Mood) => void;
  onCommit: (mood: Mood) => void;
}) {
  const { t } = useTranslation("artifacts");
  const pad = useRef<HTMLDivElement>(null);
  const gesture = usePadGesture(pad, editable, onMove, onCommit);
  const level =
    mood.x < 0.3
      ? t("design.mood.calm")
      : mood.x < 0.7
        ? t("design.mood.joyful")
        : t("design.mood.wild");
  const time = mood.y < 0.5 ? t("design.mood.day") : t("design.mood.night");
  const key = (event: KeyboardEvent<HTMLDivElement>) => {
    const delta = arrows[event.key];
    if (!delta || !editable) return;
    event.preventDefault();
    onCommit({
      x: clamp01(mood.x + delta[0]),
      y: clamp01(mood.y + delta[1]),
    });
  };
  return (
    <div className="m-moodpad">
      <div
        ref={pad}
        className="m-padb"
        role="slider"
        tabIndex={editable ? 0 : -1}
        aria-label={t("design.mood.pad")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(mood.x * 100)}
        aria-valuetext={`${level}, ${time}`}
        aria-disabled={!editable}
        onKeyDown={key}
        {...gesture}
      >
        {grains.map((grain) => (
          <s key={grain} style={{ "--c": grain % 12 } as CSSProperties} />
        ))}
        <i
          aria-hidden="true"
          style={{ left: `${mood.x * 100}%`, top: `${mood.y * 100}%` }}
        />
      </div>
      <span className="m-ax" aria-hidden="true">
        <b>{t("design.mood.calm")}</b>
        <b>{t("design.mood.wild")}</b>
      </span>
    </div>
  );
}

function SpaceRow({
  tokens,
  ops,
  editable,
}: {
  tokens: DesignToken[];
  ops: DesignOps;
  editable: boolean;
}) {
  const { t } = useTranslation("artifacts");
  const change = (delta: number) => {
    for (const each of spaceChanges(tokens, delta)) {
      void ops.token(each.name, each.value);
    }
  };
  return (
    <div className="m-mkrow">
      <span>{t("design.mood.space")}</span>
      <span className="m-mknst">
        <button
          type="button"
          aria-label={t("design.mood.lessSpace")}
          disabled={!editable}
          onClick={() => change(-2)}
        >
          −
        </button>
        <b>{spaceValue(tokens)}</b>
        <button
          type="button"
          aria-label={t("design.mood.moreSpace")}
          disabled={!editable}
          onClick={() => change(2)}
        >
          +
        </button>
      </span>
    </div>
  );
}

function MotionRow({
  tokens,
  ops,
  editable,
}: {
  tokens: DesignToken[];
  ops: DesignOps;
  editable: boolean;
}) {
  const { t } = useTranslation("artifacts");
  return (
    <div className="m-mkrow">
      <span>{t("design.mood.animated")}</span>
      <Switch
        label={t("design.mood.animated")}
        checked={motionOn(tokens)}
        disabled={!editable}
        onChange={(next) => {
          for (const each of motionChanges(tokens, next)) {
            void ops.token(each.name, each.value);
          }
        }}
      />
    </div>
  );
}

/**
 * Humeur, Espace and Animé on the Style tab: each writes tokens.css through
 * the design's own token operation, so it is a version and ⌘Z brings it back.
 */
export function MoodPanel({
  tokens,
  ops,
  editable,
}: {
  tokens: DesignToken[];
  ops: DesignOps;
  editable: boolean;
}) {
  const { t } = useTranslation("artifacts");
  const [mood, setMood] = useState<Mood>(() => readMood(tokens));
  const committing = useRef(false);
  useEffect(() => {
    if (committing.current) {
      committing.current = false;
      return;
    }
    setMood(readMood(tokens));
  }, [tokens]);
  const commit = (next: Mood) => {
    setMood(next);
    committing.current = true;
    for (const each of moodTokens(tokens, next)) {
      void ops.token(each.name, each.value);
    }
  };
  return (
    <section className="m-mkmood" aria-label={t("design.mood.title")}>
      <small className="m-lb">{t("design.mood.title")}</small>
      <Pad mood={mood} editable={editable} onMove={setMood} onCommit={commit} />
      <SpaceRow tokens={tokens} ops={ops} editable={editable} />
      <MotionRow tokens={tokens} ops={ops} editable={editable} />
      <p className="m-hint2 m-moodhint">{t("design.mood.hint")}</p>
    </section>
  );
}
