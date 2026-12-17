import { useTranslation } from "react-i18next";
import type { Tool } from "./board-node.tsx";
import { DesignToolbar } from "./design-toolbar.tsx";
import { DesignZoom } from "./design-zoom.tsx";

/**
 * What floats over the canvas: the tools (for who may change the design),
 * how a save is going, and the zoom; none ever covers another.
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
        <p
          role="alert"
          className="pop absolute top-3 left-3 z-10 rounded-sm px-2 py-1 text-xs text-danger"
        >
          {saving.error.message}
        </p>
      ) : null}
      {saving.isPending ? (
        <small className="t3 absolute top-3 right-3 z-10 text-xs">
          {t("editor.saving")}
        </small>
      ) : null}
      {tool ? (
        <DesignToolbar
          tool={tool}
          onTool={onTool}
          asking={asking}
          onAsk={onAsk}
        />
      ) : null}
      <DesignZoom nodes={nodes} />
    </>
  );
}
