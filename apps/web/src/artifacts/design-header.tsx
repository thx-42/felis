import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import type { Tool } from "./board-node.tsx";
import { Icon } from "./design-icons.tsx";
import { boardsOn } from "./design-pages.ts";
import { PageMenu, type PageMenuProps } from "./page-menu.tsx";
import type { DesignHistory } from "./use-design-history.ts";

/** Above the canvas: name, grid or single board, history, tools of review. */
export function DesignHeader({
  focused,
  tool,
  history,
  onFocus,
  onTool,
  panel,
  onPanel,
  ...menu
}: PageMenuProps & {
  focused: boolean;
  tool: Tool;
  history: DesignHistory;
  onFocus: (file: string | undefined) => void;
  onTool: (tool: Tool) => void;
  /** On a phone, the panel only shows when asked for. */
  panel: boolean;
  onPanel: () => void;
}) {
  const { t } = useTranslation("artifacts");
  const { canvas, page, editable } = menu;
  const first = boardsOn(canvas, page?.id)[0]?.file;
  return (
    <div className="flex h-11 flex-none items-center gap-2 overflow-x-auto border-b border-line bg-panel px-3 [scrollbar-width:none] max-md:[&>*]:flex-none">
      <PageMenu {...menu} />
      <span className="seg ml-1">
        <button
          type="button"
          aria-pressed={!focused}
          className={cn(!focused && "on")}
          onClick={() => onFocus(undefined)}
        >
          {t("design.grid")}
        </button>
        <button
          type="button"
          aria-pressed={focused}
          className={cn(focused && "on")}
          disabled={first === undefined}
          onClick={() => onFocus(first)}
        >
          {t("design.single")}
        </button>
      </span>
      <div className="flex-1" />
      <button
        type="button"
        className={cn("btn btn-sm md:hidden", panel && "bg-hover")}
        aria-pressed={panel}
        onClick={onPanel}
      >
        {t("design.panel")}
      </button>
      {history.error ? (
        <small role="alert" className="text-xs text-danger">
          {history.error}
        </small>
      ) : null}
      <button
        type="button"
        className="icon-btn"
        aria-label={t("design.undo")}
        title={t("design.undo")}
        disabled={!history.canUndo}
        onClick={history.undo}
      >
        <Icon name="undo" />
      </button>
      <button
        type="button"
        className="icon-btn"
        aria-label={t("design.redo")}
        title={t("design.redo")}
        disabled={!history.canRedo}
        onClick={history.redo}
      >
        <Icon name="redo" />
      </button>
      {first ? (
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => onFocus(first)}
        >
          {t("design.prototype")}
        </button>
      ) : null}
      {editable ? (
        <button
          type="button"
          className={cn("btn btn-sm", tool === "comment" && "bg-hover")}
          aria-pressed={tool === "comment"}
          onClick={() => onTool(tool === "comment" ? "select" : "comment")}
        >
          <Icon name="comment" size={15} />
          {t("design.comments")}
        </button>
      ) : null}
    </div>
  );
}
