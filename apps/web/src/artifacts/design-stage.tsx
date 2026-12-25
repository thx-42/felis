import "@xyflow/react/dist/style.css";
import {
  Background,
  BackgroundVariant,
  type NodeChangeset,
  ReactFlow,
  useReactFlow,
} from "@xyflow/react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useDesktop } from "../kit/device.ts";
import { cn } from "../lib/cn.ts";
import {
  type BoardNode,
  boardTypes,
  type Pin,
  type Tool,
} from "./board-node.tsx";
import { Controls } from "./canvas-controls.tsx";
import { type Point, shownNodes, type useNotes } from "./canvas-nodes.ts";
import { CommentBubble } from "./comment-bubble.tsx";
import { FullscreenBoard, type FullscreenFile } from "./fullscreen-board.tsx";
import { type NoteNode, NoteView } from "./note-node.tsx";
import type { Previewable } from "./queries.ts";
import type { useSaveDesign } from "./use-design-editor.ts";

const nodeTypes = { ...boardTypes, note: NoteView };

export type Shown = BoardNode | NoteNode;

const toolCursors: Record<Tool, string> = {
  select: "m-arrow",
  hand: "m-hand",
  text: "m-txt",
  rect: "m-rect",
  frame: "m-frame",
  pencil: "m-pen",
  comment: "m-msg",
  note: "m-note",
};

/**
 * The nodes are rebuilt on each change of the design; what the canvas
 * measured of them, and where a note is being dragged, carries over, or a
 * board would hide until measured again.
 */
function useKept(nodes: Shown[]) {
  const measured = useRef(new Map<string, Shown["measured"]>());
  const moved = useRef(new Map<string, Point>());
  const [, bump] = useState(0);
  const onChange = (changes: NodeChangeset<Shown>) => {
    for (const change of changes) {
      if (change.type === "dimensions" && change.dimensions) {
        measured.current.set(change.id, change.dimensions);
      } else if (change.type === "position" && change.position) {
        moved.current.set(change.id, change.position);
      }
    }
    bump((n) => n + 1);
  };
  const shown = nodes.map((node) => ({
    ...node,
    measured: measured.current.get(node.id),
    position: moved.current.get(node.id) ?? node.position,
  })) as Shown[];
  return { nodes: shown, onChange };
}

/** Room for the panel and the tools that float over the canvas. */
const besidePanel = {
  top: "60px",
  right: "330px",
  bottom: "90px",
  left: "40px",
} as const;
type Padding = number | typeof besidePanel;

/** Frames the page again each time another one opens (D-271). */
function useFitPage(
  nodes: Shown[],
  page: string | undefined,
  padding: Padding,
) {
  const flow = useReactFlow();
  const fitted = useRef(page);
  useEffect(() => {
    if (fitted.current === page) return;
    fitted.current = page;
    void flow.fitView({ padding, nodes: shownNodes(nodes) });
  });
}

/** The canvas itself: a click on its background drops a note there. */
function Flow({
  nodes,
  page,
  tool,
  onNote,
  onNoteMoved,
}: {
  nodes: Shown[];
  page: string | undefined;
  tool: Tool;
  onNote: (at: Point) => void;
  onNoteMoved: (id: string, at: Point) => void;
}) {
  const flow = useReactFlow();
  const kept = useKept(nodes);
  const padding = useDesktop() ? besidePanel : 0.1;
  useFitPage(kept.nodes, page, padding);
  return (
    <ReactFlow
      nodes={kept.nodes}
      onNodesChange={kept.onChange}
      nodeTypes={nodeTypes}
      fitView
      fitViewOptions={{ padding, nodes: shownNodes(nodes) }}
      minZoom={0.05}
      maxZoom={2}
      panOnDrag={tool === "select" || tool === "hand"}
      // A double click rewrites a text on a board (D-126).
      zoomOnDoubleClick={false}
      nodesConnectable={false}
      proOptions={{ hideAttribution: true }}
      onPaneClick={(event) =>
        onNote(
          flow.screenToFlowPosition({ x: event.clientX, y: event.clientY }),
        )
      }
      onNodeDragStop={(_event, node) => {
        if (node.type === "note") onNoteMoved(node.id, node.position);
      }}
    >
      <Background
        variant={BackgroundVariant.Dots}
        gap={20}
        size={1.2}
        color="var(--line-2)"
      />
    </ReactFlow>
  );
}

/** What opens over the canvas: a comment being written, a board full screen. */
function Overlays({
  view,
  signedIn,
  pin,
  focused,
  files,
  titleOf,
  onPin,
  onFocus,
}: {
  view: Previewable;
  signedIn: boolean;
  pin: Pin | undefined;
  focused: string | undefined;
  files: FullscreenFile[];
  titleOf: (file: string) => string;
  onPin: (pin: Pin | undefined) => void;
  onFocus: (file: string | undefined) => void;
}) {
  return (
    <>
      {pin ? (
        <CommentBubble
          artifactId={view.artifact.id}
          pin={pin}
          boardTitle={titleOf(pin.board)}
          onDone={() => onPin(undefined)}
        />
      ) : null}
      {focused ? (
        <FullscreenBoard
          view={view}
          file={focused}
          title={titleOf(focused)}
          signedIn={signedIn}
          files={files}
          onShow={onFocus}
          onBack={() => onFocus(undefined)}
        />
      ) : null}
    </>
  );
}

type Notes = ReturnType<typeof useNotes>;

/** The canvas with its zoom, tools and what opens over it. */
export function Stage({
  view,
  signedIn,
  nodes,
  page,
  tool,
  onTool,
  saving,
  notes,
  pin,
  focused,
  files,
  titleOf,
  onPin,
  onFocus,
  asking,
  onAsk,
  ask,
}: {
  view: Previewable;
  signedIn: boolean;
  nodes: Shown[];
  /** The page open, when the design has pages. */
  page: string | undefined;
  /** Undefined when nothing may be changed. */
  tool: Tool | undefined;
  onTool: (tool: Tool) => void;
  saving: ReturnType<typeof useSaveDesign>;
  notes: Notes;
  pin: Pin | undefined;
  focused: string | undefined;
  /** The boards of the page shown; without them, only the one opened. */
  files?: FullscreenFile[];
  titleOf: (file: string) => string;
  onPin: (pin: Pin | undefined) => void;
  onFocus: (file: string | undefined) => void;
  asking: boolean;
  onAsk: () => void;
  /** The bubble to ask the agent, which opens over the tools. */
  ask: ReactNode;
}) {
  const opened = nodes.flatMap((node) =>
    node.type === "board" && node.data.file === focused ? [node.data] : [],
  );
  const active = tool ?? "select";
  return (
    <div
      className={cn(
        "@container relative min-w-0 flex-1 m-dcv m-dflow",
        toolCursors[active],
      )}
    >
      <Flow
        nodes={nodes}
        page={page}
        tool={tool ?? "select"}
        onNote={(at) => {
          if (tool !== "note") return;
          notes.add(at);
          onTool("select");
        }}
        onNoteMoved={notes.move}
      />
      <Controls
        tool={tool}
        onTool={onTool}
        saving={saving}
        asking={asking}
        onAsk={onAsk}
        nodes={shownNodes(nodes)}
      />
      {ask}
      <Overlays
        view={view}
        signedIn={signedIn}
        pin={pin}
        focused={focused}
        files={files ?? opened}
        titleOf={titleOf}
        onPin={onPin}
        onFocus={onFocus}
      />
    </div>
  );
}
