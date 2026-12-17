import { useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { ArtifactFrame } from "./artifact-frame.tsx";
import { fit } from "./board-fit.ts";
import { FullscreenBar } from "./fullscreen-bar.tsx";
import {
  useAwake,
  useBoardKeys,
  useBoardRelay,
  useBrowserFullscreen,
  useSize,
} from "./fullscreen-hooks.ts";
import type { Previewable } from "./queries.ts";

export type FullscreenFile = {
  file: string;
  title: string;
  w: number;
  h: number;
  /** A web page: it takes the whole screen and scrolls (D-272). */
  expand?: "fill" | undefined;
};

/** The board a link inside one has led to: a file of the design, if any. */
function ledTo(contentUrl: string, path: string): string | undefined {
  const root = new URL(contentUrl, window.location.href).pathname;
  if (!path.startsWith(root)) return undefined;
  try {
    return decodeURIComponent(path.slice(root.length));
  } catch {
    // A malformed "%" sequence: not a board of this design.
    return undefined;
  }
}

/** Kept around a board scaled to the screen, in pixels. */
const margin = 32;

/** The board's page: across the screen, or at its own size scaled to hold. */
function BoardPage({
  view,
  file,
  title,
  size,
  signedIn,
  onFrame,
}: {
  view: Previewable;
  file: string;
  title: string;
  /** Undefined for a page that takes the whole screen. */
  size: { w: number; h: number } | undefined;
  signedIn: boolean;
  onFrame: (frame: Window | null) => void;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const screen = useSize(stage);
  const scale = size && fit(size.w, size.h, screen.w, screen.h, margin);
  return (
    <div ref={stage} className="absolute inset-0 overflow-hidden">
      <div
        className={cn(size ? "absolute top-1/2 left-1/2" : "h-full w-full")}
        style={
          size && {
            width: size.w,
            height: size.h,
            transform: `translate(-50%, -50%) scale(${scale})`,
          }
        }
      >
        <ArtifactFrame
          key={file}
          src={`${view.contentUrl}${file}`}
          slug={view.artifact.slug}
          title={title}
          signedIn={signedIn}
          onFrame={onFrame}
        />
      </div>
    </div>
  );
}

/**
 * One board full screen and working (D-272): the arrows go through the boards
 * of its page, Escape goes back to the canvas.
 */
export function FullscreenBoard({
  view,
  file,
  title,
  signedIn,
  files,
  onShow,
  onBack,
}: {
  view: Previewable;
  file: string;
  title: string;
  signedIn: boolean;
  /** The boards of the page, in order. */
  files: FullscreenFile[];
  onShow: (file: string) => void;
  onBack: () => void;
}) {
  const { t } = useTranslation("artifacts");
  const container = useRef<HTMLDivElement>(null);
  const frame = useRef<Window | null>(null);
  const onFrame = useCallback((page: Window | null) => {
    frame.current = page;
  }, []);
  const frameOf = useCallback(() => frame.current, []);
  const { awake, wake } = useAwake(2000);
  const leave = useBrowserFullscreen(container, onBack);
  const index = files.findIndex((each) => each.file === file);
  const board = files[index];
  const step = (by: -1 | 1) => {
    const next = files[index + by];
    if (next) onShow(next.file);
  };
  useBoardRelay(frameOf, {
    pointer: wake,
    here: (path) => {
      const led = ledTo(view.contentUrl, path);
      if (led && led !== file && files.some((each) => each.file === led)) {
        onShow(led);
      }
    },
  });
  useBoardKeys({
    escape: leave,
    previous: () => step(-1),
    next: () => step(1),
  });
  const size = board && board.expand !== "fill" ? board : undefined;
  return createPortal(
    <div
      ref={container}
      role="dialog"
      aria-modal="true"
      aria-label={t("design.fullscreen")}
      tabIndex={-1}
      data-theme="dark"
      onPointerMove={wake}
      onPointerDown={wake}
      className="fixed inset-0 z-50 bg-bg outline-none"
    >
      <BoardPage
        view={view}
        file={file}
        title={title}
        size={size}
        signedIn={signedIn}
        onFrame={onFrame}
      />
      {/* A frame keeps the pointer to itself: once the bar has faded, a sheet
          hears the next move. Not over a page that scrolls, which needs the
          wheel: there the bar shows again when the pointer reaches it. */}
      {size && !awake ? (
        <div
          aria-hidden="true"
          className="absolute inset-0 cursor-none pointer-coarse:hidden"
        />
      ) : null}
      <FullscreenBar
        file={file}
        title={title}
        index={Math.max(0, index)}
        total={Math.max(1, files.length)}
        awake={awake}
        frame={frameOf}
        onStep={step}
        onLeave={leave}
      />
    </div>,
    document.body,
  );
}
