import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import type { Tool } from "./board-node.tsx";
import { Icon, type iconPaths } from "./design-icons.tsx";
import { DesignZoom } from "./design-zoom.tsx";

type Entry = {
  icon: keyof typeof iconPaths;
  key:
    | "select"
    | "hand"
    | "frame"
    | "text"
    | "rectangle"
    | "pencil"
    | "note"
    | "comment";
  tool: Tool;
};

const entries: Entry[] = [
  { icon: "select", key: "select", tool: "select" },
  { icon: "hand", key: "hand", tool: "hand" },
  { icon: "frame", key: "frame", tool: "frame" },
  { icon: "text", key: "text", tool: "text" },
  { icon: "rectangle", key: "rectangle", tool: "rect" },
  { icon: "pencil", key: "pencil", tool: "pencil" },
  { icon: "note", key: "note", tool: "note" },
  { icon: "comment", key: "comment", tool: "comment" },
];

/** Escape puts non-selection tools down, back to the selection. */
function useEscapeTool(tool: Tool, onTool: (tool: Tool) => void) {
  useEffect(() => {
    if (tool === "select") return;
    const listen = (event: KeyboardEvent) => {
      if (event.key === "Escape") onTool("select");
    };
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, [tool, onTool]);
}

/**
 * The floating tools: selection, hand, frame, text, rectangle, pencil, note
 * and comment; the agent opens a bubble; then the canvas zoom.
 */
export function DesignToolbar({
  tool,
  onTool,
  asking,
  onAsk,
  nodes,
}: {
  tool: Tool;
  onTool: (tool: Tool) => void;
  asking: boolean;
  onAsk: () => void;
  nodes: { id: string }[];
}) {
  const { t } = useTranslation("artifacts");
  useEscapeTool(tool, onTool);
  return (
    <div
      className="m-tlb m-mktlb"
      role="toolbar"
      aria-label={t("design.toolbar")}
    >
      {entries.map(({ icon, key, tool: own }) => (
        <button
          key={key}
          type="button"
          className={cn("m-ig", own === tool && "m-on")}
          aria-label={t(`design.${key}`)}
          aria-pressed={own === tool}
          title={t(`design.${key}`)}
          onClick={() => onTool(own)}
        >
          <Icon name={icon} />
        </button>
      ))}
      <i />
      <button
        type="button"
        className={cn("m-ig", asking && "m-on")}
        aria-label={t("design.ask")}
        aria-pressed={asking}
        title={t("design.ask")}
        onClick={onAsk}
      >
        <Icon name="ask" />
      </button>
      <i />
      <DesignZoom nodes={nodes} />
    </div>
  );
}
