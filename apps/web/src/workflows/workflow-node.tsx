import {
  Handle,
  type Node,
  type NodeProps,
  type NodeTypes,
  Position,
} from "@xyflow/react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { isComposing } from "../lib/composing.ts";
import { useAnnotationActions } from "./annotation-actions.tsx";
import { CommentNote } from "./comment-note.tsx";
import { graphId } from "./flow-changes.ts";
import { type FlowData, familyOf } from "./flow-model.ts";
import { NodeIcon } from "./node-icon.tsx";
import { nodeSummary } from "./node-summary.ts";
import { useWorkspaceSensors } from "./sensor-options.ts";

type FlowNode = Node<FlowData>;

export function StepNode({ data }: NodeProps<FlowNode>) {
  const { t } = useTranslation("workflows");
  const sensors = useWorkspaceSensors();
  if (data.kind !== "step") return null;

  const { node, state } = data;
  const family = familyOf(node.type);
  const title = node.label ?? t(`titles.${node.type}`);
  const summary = nodeSummary(
    node,
    t,
    (id) => sensors.find((sensor) => sensor.id === id)?.name,
  );
  const quarantine = node.type === "quarantine";

  return (
    <div
      className={cn(
        "workflow-card",
        `workflow-card-${family}`,
        `flow-family-${family}`,
        quarantine && "workflow-card-quarantine",
      )}
    >
      <header className="workflow-card-header">
        <NodeIcon type={node.type} family={family} />
        <span className="workflow-card-family">{t(`families.${family}`)}</span>
        <span className="workflow-card-marks">
          {quarantine ? (
            <span className="workflow-card-badge">{t("badge.noTools")}</span>
          ) : null}
          {state ? (
            <span className={cn("workflow-card-state", `state-${state}`)}>
              {t(`states.${state}`)}
            </span>
          ) : null}
        </span>
      </header>
      <strong className="workflow-card-title">{title}</strong>
      <small className="workflow-card-summary">
        {node.type === "schedule" ? <code>{summary}</code> : summary}
      </small>
      <Handle
        type="target"
        position={Position.Left}
        className="workflow-handle"
      />
      {node.type === "if" ? (
        <BranchHandles />
      ) : (
        <Handle
          type="source"
          position={Position.Right}
          className="workflow-handle"
        />
      )}
    </div>
  );
}

/** An if node leads two ways: one handle for "yes", one for "no". */
function BranchHandles() {
  const { t } = useTranslation("workflows");
  return (
    <>
      {(["yes", "no"] as const).map((branch) => (
        <Handle
          key={branch}
          id={branch}
          type="source"
          position={Position.Right}
          className={cn("workflow-handle", `workflow-handle-${branch}`)}
        >
          <span className="workflow-branch-label">
            {t(`branches.${branch}`)}
          </span>
        </Handle>
      ))}
    </>
  );
}

export function CommentNode({ id, data }: NodeProps<FlowNode>) {
  if (data.kind !== "comment") return null;
  return <CommentNote id={graphId(id)} text={data.text} author={data.author} />;
}

function GroupBody({ id, label }: { id: string; label: string }) {
  const { t } = useTranslation("workflows");
  const actions = useAnnotationActions();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(label);
  const cancelled = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const groupId = graphId(id);

  useEffect(() => {
    if (editing) input.current?.select();
  }, [editing]);

  function start(event: { stopPropagation: () => void }): void {
    if (actions === undefined) return;
    event.stopPropagation();
    cancelled.current = false;
    setValue(label);
    setEditing(true);
  }

  function commit(): void {
    setEditing(false);
    if (actions === undefined || cancelled.current) {
      cancelled.current = false;
      return;
    }
    actions.renameGroup(groupId, value);
  }

  function keyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (isComposing(event)) return;
    if (event.key === "Escape") cancelled.current = true;
    if (event.key === "Escape" || event.key === "Enter") {
      event.preventDefault();
      event.currentTarget.blur();
    }
  }

  return (
    <div className="workflow-group">
      {editing ? (
        <input
          ref={input}
          className="nodrag workflow-group-name"
          aria-label={t("group.rename")}
          maxLength={80}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onBlur={commit}
          onKeyDown={keyDown}
        />
      ) : (
        <button
          type="button"
          className="nodrag workflow-group-label"
          aria-label={t("group.rename")}
          onDoubleClick={start}
          onKeyDown={(event) => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            start(event);
          }}
        >
          {label}
        </button>
      )}
    </div>
  );
}

export function GroupNode({ id, data }: NodeProps<FlowNode>) {
  if (data.kind !== "group") return null;
  return <GroupBody id={id} label={data.label} />;
}

export const nodeTypes: NodeTypes = {
  step: StepNode,
  comment: CommentNode,
  group: GroupNode,
};
