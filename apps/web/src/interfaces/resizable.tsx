import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useState,
} from "react";
import { useTranslation } from "react-i18next";

const narrowest = 280;
const widest = 720;
const within = (width: number) =>
  Math.round(Math.min(widest, Math.max(narrowest, width)));

const sizeOf = (width: number) =>
  width < 360
    ? "small"
    : width < 480
      ? "phone"
      : width < 640
        ? "panel"
        : "computer";

/** An interface at any width: its right edge is pulled, or moved with the arrows. */
export function Resizable({ children }: { children: ReactNode }) {
  const { t } = useTranslation("interfaces");
  const [width, setWidth] = useState(420);
  const pull = (event: PointerEvent<HTMLDivElement>) => {
    const frame = event.currentTarget.parentElement;
    if (!frame || !event.currentTarget.hasPointerCapture(event.pointerId))
      return;
    // The frame is centred: its edge moves half as fast as its width.
    const { left, width: shown } = frame.getBoundingClientRect();
    setWidth(within((event.clientX - left - shown / 2) * 2));
  };
  const press = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -20, ArrowRight: 20 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    setWidth((now) => within(now + step));
  };
  return (
    <div className="m-gst">
      <div className="m-gfr" style={{ width }}>
        {children}
        <div
          className="m-grp"
          role="slider"
          tabIndex={0}
          aria-label={t("width")}
          aria-valuemin={narrowest}
          aria-valuemax={widest}
          aria-valuenow={width}
          onPointerDown={(event) =>
            event.currentTarget.setPointerCapture(event.pointerId)
          }
          onPointerMove={pull}
          onKeyDown={press}
        />
      </div>
      <span className="m-gwl">{t(`sizes.${sizeOf(width)}`, { width })}</span>
    </div>
  );
}
