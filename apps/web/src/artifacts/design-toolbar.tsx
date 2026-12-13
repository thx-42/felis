import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import type { Tool } from "./board-node.tsx";
import { Icon, type iconPaths } from "./design-icons.tsx";

type Entry = {
  icon: keyof typeof iconPaths;
  key: "select" | "hand" | "text" | "rectangle" | "frame" | "note" | "pencil";
  tool: Tool;
};

const entries: Entry[] = [
  { icon: "select", key: "select", tool: "select" },
  { icon: "hand", key: "hand", tool: "hand" },
  { icon: "text", key: "text", tool: "text" },
  { icon: "rectangle", key: "rectangle", tool: "rect" },
  { icon: "frame", key: "frame", tool: "frame" },
  { icon: "note", key: "note", tool: "note" },
  { icon: "pencil", key: "pencil", tool: "pencil" },
];

/** Escape puts the pencil down, back to the selection. */
function usePencilDown(tool: Tool, onTool: (tool: Tool) => void) {
  useEffect(() => {
    if (tool !== "pencil") return;
    const listen = (event: KeyboardEvent) => {
      if (event.key === "Escape") onTool("select");
    };
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, [tool, onTool]);
}

/**
 * The floating tools: selection, hand, note, text, rectangle, frame and
 * pencil; the agent opens a bubble.
 */
export function DesignToolbar({
  tool,
  onTool,
  asking,
  onAsk,
}: {
  tool: Tool;
  onTool: (tool: Tool) => void;
  asking: boolean;
  onAsk: () => void;
}) {
  const { t } = useTranslation("artifacts");
  usePencilDown(tool, onTool);
  return (
    <div className="pop pointer-events-auto absolute bottom-6 left-1/2 z-10 flex h-12 max-w-[calc(100%-1rem)] -translate-x-1/2 overflow-x-auto [scrollbar-width:none] [&>*]:flex-none items-center gap-0.5 rounded-xl bg-raised p-1.5">
      {entries.map(({ icon, key, tool: own }) => (
        <button
          key={key}
          type="button"
          className={cn("icon-btn size-9", own === tool && "on")}
          aria-label={t(`design.${key}`)}
          aria-pressed={own === tool}
          title={t(`design.${key}`)}
          onClick={() => onTool(own)}
        >
          <Icon name={icon} />
        </button>
      ))}
      <span className="mx-1.5 h-6 w-px bg-line-2" aria-hidden="true" />
      <button
        type="button"
        className={cn("btn btn-ghost h-9", asking && "bg-hover")}
        aria-pressed={asking}
        onClick={onAsk}
      >
        <Icon name="ask" />
        {t("design.ask")}
      </button>
    </div>
  );
}
