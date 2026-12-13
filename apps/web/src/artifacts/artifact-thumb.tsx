import type { Canvas, ListedArtifact } from "@felis/shared";
import { type RefObject, useEffect, useRef, useState } from "react";
import { cn } from "../lib/cn.ts";
import { ArtifactFrame } from "./artifact-frame.tsx";
import { useCanvas } from "./design-queries.ts";

/** The window an app is laid out in before it is drawn small. */
const appWidth = 1280;

/** The box's width, and whether it is on screen, or about to be. */
function useOnScreen(box: RefObject<HTMLDivElement | null>) {
  const [width, setWidth] = useState(0);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const element = box.current;
    if (element === null) return;
    const resized = new ResizeObserver(() => setWidth(element.clientWidth));
    const seen = new IntersectionObserver(
      ([entry]) => setNear(entry?.isIntersecting === true),
      { rootMargin: "200px" },
    );
    resized.observe(element);
    seen.observe(element);
    return () => {
      resized.disconnect();
      seen.disconnect();
    };
  }, [box]);
  return { width, near };
}

function AppThumb({
  artifact,
  src,
  width,
}: {
  artifact: ListedArtifact;
  src: string;
  width: number;
}) {
  const scale = width / appWidth;
  return (
    <div
      className="origin-top-left"
      style={{
        width: appWidth,
        height: `${100 / scale}%`,
        transform: `scale(${scale})`,
      }}
    >
      <ArtifactFrame
        src={src}
        slug={artifact.slug}
        title={artifact.title}
        signedIn
        still
      />
    </div>
  );
}

type Board = Canvas["boards"][number];

/** A design's first boards, side by side at the same height. */
function DesignThumb({ src, height }: { src: string; height: number }) {
  const boards = useCanvas(src).data?.boards.slice(0, 3) ?? [];
  return (
    <div className="flex h-full items-center justify-center gap-3 px-4">
      {boards.map((board: Board) => {
        const scale = height / board.h;
        return (
          <div
            key={board.file}
            className="flex-none overflow-hidden rounded-xs border border-line-2 bg-white"
            style={{ width: board.w * scale, height }}
          >
            <iframe
              src={`${src}${board.file}`}
              title={board.title}
              sandbox="allow-scripts"
              tabIndex={-1}
              className="block origin-top-left border-0"
              style={{
                width: board.w,
                height: board.h,
                transform: `scale(${scale})`,
              }}
            />
          </div>
        );
      })}
    </div>
  );
}

/**
 * The artifact itself, drawn small. Its page runs only while it is on screen,
 * and only reads: nothing is asked or written from a list.
 */
export function ArtifactThumb({
  artifact,
  small = false,
}: {
  artifact: ListedArtifact;
  small?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const { width, near } = useOnScreen(box);
  // The list brings a newly signed address each time: the first one is kept,
  // or every refresh would start the page over.
  const [src] = useState(artifact.contentUrl);
  return (
    <div
      ref={box}
      aria-hidden="true"
      inert
      className={cn(
        "pointer-events-none relative overflow-hidden border-b border-line bg-panel",
        small ? "h-24" : "h-44",
        artifact.kind === "design" &&
          "bg-[radial-gradient(var(--line-2)_1px,transparent_1px)] bg-size-[14px_14px]",
      )}
    >
      {near && width > 0 ? (
        artifact.kind === "design" ? (
          <DesignThumb src={src} height={small ? 72 : 136} />
        ) : (
          <AppThumb artifact={artifact} src={src} width={width} />
        )
      ) : null}
    </div>
  );
}
