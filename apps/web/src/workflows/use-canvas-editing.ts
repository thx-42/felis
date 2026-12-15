import type { WorkflowGraph } from "@felis/shared";
import {
  type Connection,
  type Edge,
  type EdgeChangeset,
  type Node,
  type NodeChange,
  type NodeChangeset,
  useEdgesState,
  useNodesState,
} from "@xyflow/react";
import { useEffect, useRef, useState } from "react";
import {
  applyConnection,
  deleteItems,
  graphId,
  movedItems,
} from "./flow-changes.ts";
import { type FlowData, graphToFlow, type StepState } from "./flow-model.ts";
import { moveItems } from "./graph-edit.ts";

type FlowNode = Node<FlowData>;
type Move = { x: number; y: number };

const GROUP_PREFIX = "group:";

/** Group frames become draggable in editing mode, on top of the pane. */
function editableFlow(
  flow: { nodes: FlowNode[]; edges: Edge[] },
  editable: boolean,
): { nodes: FlowNode[]; edges: Edge[] } {
  if (!editable) return flow;
  return {
    ...flow,
    nodes: flow.nodes.map((node) =>
      node.data.kind === "group"
        ? {
            ...node,
            draggable: true,
            selectable: false,
            style: { ...node.style, pointerEvents: "auto" as const },
          }
        : node,
    ),
  };
}

/** The nodes a dragged group frame carries along, by the frame's shift. */
function groupMoves(
  graph: WorkflowGraph,
  nodes: readonly FlowNode[],
  changes: Iterable<NodeChange>,
): Record<string, Move> {
  const moves: Record<string, Move> = {};
  for (const change of changes) {
    if (change.type !== "position" || change.dragging === true) continue;
    if (change.position === undefined) continue;
    if (!change.id.startsWith(GROUP_PREFIX)) continue;

    const group = graph.groups.find((entry) => entry.id === graphId(change.id));
    const frame = nodes.find((entry) => entry.id === change.id);
    if (group === undefined || frame === undefined) continue;

    const dx = change.position.x - frame.position.x;
    const dy = change.position.y - frame.position.y;
    for (const id of group.nodes) {
      const node = nodes.find((entry) => entry.id === id);
      if (node)
        moves[id] = { x: node.position.x + dx, y: node.position.y + dy };
    }
  }
  return moves;
}

/** The React Flow props that turn the canvas from a preview into an editor. */
export type CanvasEditing = {
  nodesDraggable: boolean;
  nodesConnectable: boolean;
  elementsSelectable: boolean;
  deleteKeyCode: string[] | null;
  onNodesChange?: (changes: NodeChangeset<FlowNode>) => void;
  onEdgesChange?: (changes: EdgeChangeset<Edge>) => void;
  onDelete?: (deleted: { nodes: FlowNode[]; edges: Edge[] }) => void;
  onConnect?: (connection: Connection) => void;
};

/** Selected ids survive a graph refresh, so a saved drag keeps its selection. */
function keepSelection<T extends { id: string; selected?: boolean }>(
  next: T[],
  current: readonly T[],
): T[] {
  const selected = new Set(
    current.filter((item) => item.selected).map((item) => item.id),
  );
  if (selected.size === 0) return next;
  return next.map((item) =>
    selected.has(item.id) ? { ...item, selected: true } : item,
  );
}

function editingProps(
  editable: boolean,
  handlers: Pick<
    CanvasEditing,
    "onNodesChange" | "onEdgesChange" | "onDelete" | "onConnect"
  >,
): CanvasEditing {
  const flags = {
    nodesDraggable: editable,
    nodesConnectable: editable,
    elementsSelectable: editable,
    deleteKeyCode: editable ? ["Backspace", "Delete"] : null,
  };
  return editable ? { ...flags, ...handlers } : flags;
}

function trackDragging(
  changes: NodeChangeset<FlowNode>,
  ref: { current: boolean },
): void {
  for (const change of changes) {
    if (change.type !== "position") continue;
    if (change.dragging === true) ref.current = true;
    else if (change.dragging === false) ref.current = false;
  }
}

/** The flow on screen and the handlers that write edits back into the graph. */
export function useCanvasEditing(
  graph: WorkflowGraph,
  states: Record<string, StepState> | undefined,
  onChange: ((graph: WorkflowGraph) => void) | undefined,
): {
  flow: { nodes: FlowNode[]; edges: Edge[] };
  editing: CanvasEditing;
  clearSelection: () => void;
} {
  const editable = onChange !== undefined;
  const initial = useState(() =>
    editableFlow(graphToFlow(graph, states), editable),
  )[0];
  const [nodes, setNodes, applyNodes] = useNodesState<FlowNode>(initial.nodes);
  const [edges, setEdges, applyEdges] = useEdgesState<Edge>(initial.edges);
  const draggingRef = useRef(false);

  useEffect(() => {
    if (draggingRef.current) return;
    const next = editableFlow(graphToFlow(graph, states), editable);
    setNodes((current) => keepSelection(next.nodes, current));
    setEdges((current) => keepSelection(next.edges, current));
  }, [graph, states, editable, setNodes, setEdges]);

  function changeNodes(changes: NodeChangeset<FlowNode>): void {
    trackDragging(changes, draggingRef);
    applyNodes(changes);
    if (onChange === undefined) return;
    const list = [...changes];
    // `onDelete` turns removals into graph changes, together with their links.
    if (list.some((change) => change.type === "remove")) return;
    const notGroups = list.filter(
      (change) =>
        change.type !== "position" || !change.id.startsWith(GROUP_PREFIX),
    );
    const moves = {
      ...movedItems(notGroups),
      ...groupMoves(graph, nodes, list),
    };
    if (Object.keys(moves).length > 0) onChange(moveItems(graph, moves));
  }

  const deleteSelection = (deleted: { nodes: FlowNode[]; edges: Edge[] }) =>
    onChange?.(
      deleteItems(
        graph,
        deleted.nodes.map((node) => node.id),
        deleted.edges,
      ),
    );
  const clearSelection = () =>
    setNodes((current) =>
      current.map((node) =>
        node.selected ? { ...node, selected: false } : node,
      ),
    );
  return {
    flow: { nodes, edges },
    editing: editingProps(editable, {
      onNodesChange: changeNodes,
      onEdgesChange: applyEdges,
      onDelete: deleteSelection,
      onConnect: (connection) => onChange?.(applyConnection(graph, connection)),
    }),
    clearSelection,
  };
}
