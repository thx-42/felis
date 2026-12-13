import { useTranslation } from "react-i18next";
import { cn } from "../../lib/cn.ts";
import {
  leaves,
  type PaneKind,
  type PaneNode,
  toolKinds,
} from "./pane-tree.ts";

/** Browser, VS Code, terminal, VM: each opens its pane, or closes it. */
export function ToolButtons({
  tree,
  onTool,
}: {
  tree: PaneNode;
  onTool: (kind: PaneKind) => void;
}) {
  const { t } = useTranslation("projects");
  const open = new Set(leaves(tree).map((leaf) => leaf.kind));
  return (
    <div
      role="toolbar"
      aria-label={t("code.layout.tools")}
      className="flex gap-1.5"
    >
      {toolKinds.map((kind) => (
        <button
          key={kind}
          type="button"
          aria-pressed={open.has(kind)}
          className={cn("btn btn-sm", open.has(kind) && "bg-raised")}
          onClick={() => onTool(kind)}
        >
          {t(`code.layout.kind.${kind}`)}
        </button>
      ))}
    </div>
  );
}
