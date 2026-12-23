import { type KeyboardEvent, type PointerEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { useDesktop } from "../kit/device.ts";
import { ArtifactFrame } from "./artifact-frame.tsx";
import type { PageProblem } from "./bridge-host.ts";
import type { Previewable } from "./queries.ts";

const presets = [
  { key: "phone", width: 350 },
  { key: "panel", width: 560 },
  { key: "desktop", width: 860 },
] as const;

const narrowest = 300;
const widest = 960;
const clamp = (width: number) =>
  Math.round(Math.min(widest, Math.max(narrowest, width)));

/** The app in a frame whose width one may drag or pick from presets. */
export function AppFrame({
  view,
  onProblem,
}: {
  view: Previewable;
  onProblem: (problem: PageProblem) => void;
}) {
  const { t } = useTranslation("artifacts");
  const desktop = useDesktop();
  const [width, setWidth] = useState(() => (desktop ? 760 : 350));
  const start = (event: PointerEvent<HTMLElement>) => {
    const handle = event.currentTarget;
    const from = event.clientX;
    const base = width;
    handle.setPointerCapture(event.pointerId);
    const move = (moved: globalThis.PointerEvent) =>
      setWidth(clamp(base + (moved.clientX - from)));
    const stop = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", stop);
      handle.removeEventListener("pointercancel", stop);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", stop);
    handle.addEventListener("pointercancel", stop);
  };
  const onKey = (event: KeyboardEvent<HTMLElement>) => {
    const step = event.shiftKey ? 60 : 20;
    if (event.key === "ArrowLeft") setWidth((now) => clamp(now - step));
    else if (event.key === "ArrowRight") setWidth((now) => clamp(now + step));
    else return;
    event.preventDefault();
  };
  return (
    <div className="m-gst">
      <div className="m-gfr m-appframe" style={{ width: `${width}px` }}>
        <div className="m-apc">
          <ArtifactFrame
            key={view.contentUrl}
            src={view.contentUrl}
            slug={view.artifact.slug}
            title={view.artifact.title}
            signedIn
            onProblem={onProblem}
          />
        </div>
        <div
          className="m-grp"
          role="slider"
          tabIndex={0}
          aria-label={t("app.width")}
          aria-valuemin={narrowest}
          aria-valuemax={widest}
          aria-valuenow={width}
          onPointerDown={start}
          onKeyDown={onKey}
        />
      </div>
      <span className="m-appfoot">
        <span className="m-gwl">{t("app.widthValue", { width })}</span>
        <fieldset className="m-set0 m-sgm" aria-label={t("app.size")}>
          {presets.map((preset) => (
            <button
              key={preset.key}
              type="button"
              aria-pressed={width === preset.width}
              className={width === preset.width ? "m-on" : undefined}
              onClick={() => setWidth(preset.width)}
            >
              {t(`app.${preset.key}`)}
            </button>
          ))}
        </fieldset>
      </span>
    </div>
  );
}
