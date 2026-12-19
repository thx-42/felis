import { type Node, type NodeProps, useViewport } from "@xyflow/react";
import { type MouseEvent, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  ButtonMenu,
  type MenuEntry,
  RightClickMenu,
} from "../app-views/menu.tsx";
import { cn } from "../lib/cn.ts";
import { tellBoard } from "./design-bridge.ts";
import type { DesignComment } from "./design-queries.ts";
import { PencilLayer } from "./pencil-layer.tsx";
import type { Point } from "./pencil-path.ts";
import { TimelineButton } from "./timeline-bar.tsx";
import { useTimeline } from "./use-timeline.ts";

export type InsertKind = "text" | "rect" | "frame";
export type Tool =
  | "select"
  | "hand"
  | "comment"
  | "note"
  | "pencil"
  | InsertKind;
const isInsert = (tool: Tool): tool is InsertKind =>
  tool === "text" || tool === "rect" || tool === "frame";
/** A point of a board, or the whole board when it has none. */
export type Pin = { board: string; x?: number; y?: number };

export type BoardData = {
  file: string;
  title: string;
  src: string;
  w: number;
  h: number;
  tool: Tool;
  /** Whether a human may pick and change its elements (D-126). */
  editable: boolean;
  /** A double click on its name shows it full screen (D-272). */
  onFull: (file: string) => void;
  /** A right click on its name: the pages it may move to (D-271). */
  moveTo?: MenuEntry[] | undefined;
  /** A text of this board is being rewritten: the pointer goes to it. */
  writing: boolean;
  comments: DesignComment[];
  onPin: (pin: Pin) => void;
  onFrame: (file: string, frame: Window | null) => void;
  frameOf: (file: string) => Window | undefined;
  onWrite: (file: string) => void;
  /** A click on the board with an inserting tool adds an element. */
  onInsert: (file: string, kind: InsertKind) => void;
  /** A line drawn with the pencil, in the board's own pixels. */
  onDraw: (file: string, points: Point[]) => void;
};
export type BoardNode = Node<BoardData, "board">;

/** Where the pointer is, in the board's own pixels whatever the zoom. */
function pointOn(event: MouseEvent<HTMLElement>, data: BoardData) {
  const box = event.currentTarget.getBoundingClientRect();
  const scale = box.width / data.w;
  return {
    x: Math.round((event.clientX - box.left) / scale),
    y: Math.round((event.clientY - box.top) / scale),
  };
}

function Pins({ comments }: { comments: DesignComment[] }) {
  return comments.map((comment, index) =>
    comment.x === null || comment.y === null ? null : (
      <span
        key={comment.id}
        title={comment.text}
        className={cn(
          "pointer-events-none absolute grid size-6 -translate-y-full place-items-center rounded-[50%_50%_50%_0] border-2 border-panel text-xs font-semibold text-bg",
          comment.settled ? "bg-ink-3" : "bg-accent",
        )}
        style={{ left: comment.x, top: comment.y }}
      >
        {comment.settled ? "✓" : index + 1}
      </span>
    ),
  );
}

/** The strip above a board: its name and a comment on all of it. */
function Strip({ data }: { data: BoardData }) {
  const { t } = useTranslation("artifacts");
  // The strip above a board reads the same at any zoom.
  const { zoom } = useViewport();
  const timeline = useTimeline(() => data.frameOf(data.file));
  const strip = (
    <div
      className="flex items-center gap-2 pb-1"
      style={{ fontSize: 12 / zoom }}
    >
      <TimelineButton
        timeline={timeline}
        size={14 / zoom}
        className="nodrag grid place-items-center text-ink-2 hover:text-ink"
      />
      {/* No button: the sheet below already is one by the board's name. */}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: a pointer shortcut; the header's full screen button does it from the keyboard */}
      <small
        className="nodrag min-w-0 flex-1 cursor-default truncate t3 text-[1em]"
        title={t("design.fullscreenHint")}
        onDoubleClick={() => data.onFull(data.file)}
      >
        {data.title}
      </small>
      {data.moveTo ? (
        <ButtonMenu
          label={t("design.pageMove")}
          entries={data.moveTo}
          className="nodrag icon-btn size-[3.67em] flex-none text-[1em] md:pointer-fine:hidden"
        >
          ⋯
        </ButtonMenu>
      ) : null}
      {data.editable ? (
        <button
          type="button"
          onClick={() => data.onPin({ board: data.file })}
          className="nodrag rounded-xs border border-line bg-raised px-[0.6em] py-[0.2em] text-[1em] text-ink"
        >
          {t("editor.commentBoard")}
        </button>
      ) : null}
    </div>
  );
  return data.moveTo ? (
    <RightClickMenu entries={data.moveTo}>{strip}</RightClickMenu>
  ) : (
    strip
  );
}

/**
 * One board: its page at its size, under a sheet that keeps the pointer, so
 * the canvas pans and zooms over it; the sheet tells the page where it
 * points, to show, pick or rewrite an element (D-126).
 */
export function BoardView({ data }: NodeProps<BoardNode>) {
  const frame = () => data.frameOf(data.file);
  const select = data.tool === "select" && data.editable;
  const element = useRef<HTMLIFrameElement | null>(null);
  return (
    <div style={{ width: data.w }}>
      <Strip data={data} />
      <div
        className="relative overflow-hidden border border-line bg-white"
        style={{ width: data.w, height: data.h }}
      >
        <iframe
          ref={(node) => {
            element.current = node;
            data.onFrame(data.file, node?.contentWindow ?? null);
          }}
          src={data.src}
          title={data.title}
          sandbox="allow-scripts"
          tabIndex={-1}
          className={cn(
            "h-full w-full border-0",
            !data.writing && "pointer-events-none",
          )}
        />
        <button
          type="button"
          aria-label={data.title}
          onMouseMove={(event) => {
            if (select)
              tellBoard(frame(), { kind: "hoverAt", ...pointOn(event, data) });
          }}
          onMouseLeave={() =>
            tellBoard(frame(), { kind: "hoverAt", x: null, y: null })
          }
          onClick={(event) => {
            // Space or Enter on the sheet is no click on the page.
            if (event.detail === 0) return;
            const point = pointOn(event, data);
            if (data.tool === "comment")
              data.onPin({ board: data.file, ...point });
            if (select) {
              tellBoard(frame(), {
                kind: "pickAt",
                ...point,
                add: event.shiftKey,
              });
            }
            if (data.editable && isInsert(data.tool))
              data.onInsert(data.file, data.tool);
          }}
          onDoubleClick={(event) => {
            if (!select) return;
            data.onWrite(data.file);
            // A frame of another origin may not take the focus by itself.
            element.current?.focus();
            tellBoard(frame(), { kind: "editAt", ...pointOn(event, data) });
          }}
          className={cn(
            "absolute inset-0 bg-transparent",
            data.writing && "pointer-events-none",
            (data.tool === "comment" || isInsert(data.tool)) &&
              "nodrag cursor-crosshair",
            select && "cursor-default",
          )}
        />
        <PencilLayer data={data} />
        <Pins comments={data.comments} />
      </div>
    </div>
  );
}

export const boardTypes = { board: BoardView };
