import type { WorkflowGraph, WorkflowNode } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Sheet } from "../kit/sheet.tsx";
import { removeItems, updateNode } from "./graph-edit.ts";
import { NodeForm, type RoomOption } from "./node-forms.tsx";
import { upstreamFields } from "./upstream.ts";

/** The settings of one block of the phrase, in a sheet over it. */
export function NodeSheet({
  node,
  graph,
  agents,
  humans,
  rooms,
  onChange,
  onClose,
}: {
  node: WorkflowNode;
  graph: WorkflowGraph;
  agents: readonly string[];
  humans: readonly string[];
  rooms: readonly RoomOption[];
  onChange: (graph: WorkflowGraph) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("workflows");
  const title = node.label ?? t(`titles.${node.type}`);
  const inputId = `wf-node-${node.id}-label`;
  return (
    <Sheet title={title} onClose={onClose}>
      <div className="wf-node-sheet">
        <div>
          <label className="m-lb" htmlFor={inputId}>
            {t("forms.label")}
          </label>
          <input
            id={inputId}
            className="m-fld"
            value={node.label ?? ""}
            maxLength={80}
            autoComplete="off"
            onChange={(event) =>
              onChange(
                updateNode(graph, node.id, {
                  label:
                    event.target.value === "" ? undefined : event.target.value,
                }),
              )
            }
          />
        </div>
        <NodeForm
          key={node.id}
          node={node}
          upstream={upstreamFields(graph, node.id)}
          agents={agents}
          humans={humans}
          rooms={rooms}
          onChange={(config) =>
            onChange(updateNode(graph, node.id, { config }))
          }
        />
        <button
          type="button"
          className="m-bt wf-del"
          onClick={() => {
            onChange(removeItems(graph, [node.id]));
            onClose();
          }}
        >
          {t("forms.delete")}
        </button>
      </div>
    </Sheet>
  );
}
