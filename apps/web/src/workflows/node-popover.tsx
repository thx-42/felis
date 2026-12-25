import type { WorkflowGraph, WorkflowNode } from "@felis/shared";
import type { Node } from "@xyflow/react";
import { type JSX, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/button.tsx";
import { CloseIcon } from "../ui/close-icon.tsx";
import { type FlowData, familyOf, type NodeFamily } from "./flow-model.ts";
import { removeItems, updateNode } from "./graph-edit.ts";
import { NodeForm } from "./node-forms.tsx";
import type { RoomOption } from "./node-forms-fields.tsx";
import { upstreamFields } from "./upstream.ts";

const NODE_WIDTH = 180;
const NODE_HEIGHT = 92;
const POPOVER_WIDTH = 312;
const GAP = 12;
const MARGIN = 8;
const ARROW = 6;
const SHIFT = 60;

type Point = { x: number; y: number };

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}

/** Where the popover sits, in container pixels, just under the node. */
function placement(
  position: Point,
  zoom: number,
  toScreen: (point: Point) => Point,
  container: HTMLDivElement | null,
): { left: number; top: number; arrow: number } {
  const screen = toScreen(position);
  const bounds = container?.getBoundingClientRect();
  const leftInContainer = screen.x - (bounds?.left ?? 0);
  const width = bounds?.width ?? POPOVER_WIDTH + MARGIN * 2;
  const left = clamp(
    leftInContainer - SHIFT,
    MARGIN,
    width - POPOVER_WIDTH - MARGIN,
  );
  return {
    left,
    top: screen.y - (bounds?.top ?? 0) + NODE_HEIGHT * zoom + GAP,
    arrow: clamp(
      leftInContainer + (NODE_WIDTH * zoom) / 2 - left - ARROW,
      MARGIN,
      POPOVER_WIDTH - ARROW * 2,
    ),
  };
}

/** Closes the popover on Escape, wherever the focus sits. */
function useEscape(onClose: () => void): void {
  useEffect(() => {
    function close(event: KeyboardEvent): void {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);
}

function PopoverHeader({
  family,
  title,
  onClose,
  onDelete,
}: {
  family: NodeFamily;
  title: string;
  onClose: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation("workflows");
  return (
    <header className="flex items-center justify-between gap-2">
      <span className="flex min-w-0 items-center gap-2">
        <span className="eyebrow">{t(`families.${family}`)}</span>
        <strong className="truncate text-sm">{title}</strong>
      </span>
      <span className="flex shrink-0 items-center gap-[5px]">
        <Button variant="ghost" size="sm" onClick={onDelete}>
          {t("forms.delete")}
        </Button>
        <button
          type="button"
          className="icon-btn"
          aria-label={t("forms.close")}
          onClick={onClose}
        >
          <CloseIcon />
        </button>
      </span>
    </header>
  );
}

function LabelField({
  label,
  onChange,
}: {
  label: string;
  onChange: (label: string) => void;
}) {
  const { t } = useTranslation("workflows");
  return (
    <label className="label grid gap-0.5">
      {t("forms.label")}
      <input
        type="text"
        value={label}
        maxLength={80}
        onChange={(event) => onChange(event.target.value)}
        className="input w-full"
      />
    </label>
  );
}

type SelectedNodePopoverProps = {
  graph: WorkflowGraph;
  selectedId: string | undefined;
  nodes: readonly Node<FlowData>[];
  zoom: number;
  toScreen: (point: Point) => Point;
  container: HTMLDivElement | null;
  agents: readonly string[];
  humans: readonly string[];
  rooms: readonly RoomOption[];
  onChange: (graph: WorkflowGraph) => void;
  onClose: () => void;
};

/** The settings of the selected node, floating under it in the canvas. */
export function SelectedNodePopover(
  props: SelectedNodePopoverProps,
): JSX.Element | null {
  const { t } = useTranslation("workflows");
  useEscape(props.onClose);
  const node = props.graph.nodes.find((entry) => entry.id === props.selectedId);
  const flowNode = props.nodes.find((entry) => entry.id === props.selectedId);
  if (node === undefined || flowNode === undefined) return null;

  const { left, top, arrow } = placement(
    flowNode.position,
    props.zoom,
    props.toScreen,
    props.container,
  );
  const title = node.label ?? t(`titles.${node.type}`);
  const nodeId = node.id;

  function changeLabel(label: string): void {
    props.onChange(
      updateNode(props.graph, nodeId, {
        label: label === "" ? undefined : label,
      }),
    );
  }

  function deleteNode(): void {
    props.onChange(removeItems(props.graph, [nodeId]));
    props.onClose();
  }

  function changeConfig(config: WorkflowNode["config"]): void {
    props.onChange(updateNode(props.graph, nodeId, { config }));
  }

  return (
    <div
      role="dialog"
      aria-label={title}
      style={{ left, top }}
      className="pop absolute z-20 grid max-h-[70vh] w-[312px] grid-cols-[minmax(0,1fr)] gap-2 overflow-x-hidden overflow-y-auto p-[13px] text-ink"
    >
      <span
        aria-hidden="true"
        style={{ left: arrow }}
        className="absolute -top-[7px] size-3 rotate-45 border-t border-l border-line-2 bg-surface"
      />
      <PopoverHeader
        family={familyOf(node.type)}
        title={title}
        onClose={props.onClose}
        onDelete={deleteNode}
      />
      <LabelField label={node.label ?? ""} onChange={changeLabel} />
      <NodeForm
        key={node.id}
        node={node}
        upstream={upstreamFields(props.graph, node.id)}
        agents={props.agents}
        humans={props.humans}
        rooms={props.rooms}
        onChange={changeConfig}
      />
    </div>
  );
}
