import { useTranslation } from "react-i18next";
import type { Tool } from "./board-node.tsx";
import { DesignToolbar } from "./design-toolbar.tsx";
import { DesignZoom } from "./design-zoom.tsx";

/**
 * What floats over the canvas: the tools (for who may change the design),
 * how a save is going, and the zoom in the same bar; none ever covers another.
 */
export function Controls({
  tool,
  onTool,
  saving,
  asking,
  onAsk,
  nodes,
}: {
  tool: Tool | undefined;
  onTool: (tool: Tool) => void;
  saving: { isPending: boolean; error: Error | null };
  asking: boolean;
  onAsk: () => void;
  /** What "fit" frames: the open page. */
  nodes: { id: string }[];
}) {
  const { t } = useTranslation("artifacts");
  return (
    <>
      {saving.error ? (
        <p role="alert" className="m-mk-sent m-mksave">
          {saving.error.message}
        </p>
      ) : null}
      {saving.isPending ? (
        <small className="m-hint2 m-mksave">{t("editor.saving")}</small>
      ) : null}
      {tool ? (
        <DesignToolbar
          tool={tool}
          onTool={onTool}
          asking={asking}
          onAsk={onAsk}
          nodes={nodes}
        />
      ) : (
        <div
          className="m-tlb m-mktlb"
          role="toolbar"
          aria-label={t("design.zoom")}
        >
          <DesignZoom nodes={nodes} />
        </div>
      )}
    </>
  );
}
