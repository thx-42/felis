import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import type { Tool } from "./board-node.tsx";
import { Icon, type iconPaths } from "./design-icons.tsx";
import { boardsOn } from "./design-pages.ts";
import { InHeader } from "./header-slot.tsx";
import { PageMenu, type PageMenuProps } from "./page-menu.tsx";
import type { DesignHistory } from "./use-design-history.ts";

function IconButton({
  icon,
  label,
  pressed,
  disabled,
  onClick,
}: {
  icon: keyof typeof iconPaths;
  label: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={cn("icon-btn flex-none", pressed && "bg-hover")}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={icon} />
    </button>
  );
}

/** Its own bar, where the design is shown without an artifact's header. */
const alone = (children: ReactNode) => (
  <div className="flex h-11 flex-none items-center gap-2 overflow-x-auto border-b border-line bg-panel px-3 [scrollbar-width:none] max-md:[&>*]:flex-none">
    {children}
  </div>
);

/** Pages, history, full screen, comments and the panel, in the artifact's header. */
export function DesignHeader({
  tool,
  history,
  onFocus,
  onTool,
  panel,
  onPanel,
  ...menu
}: PageMenuProps & {
  tool: Tool;
  history: DesignHistory;
  onFocus: (file: string | undefined) => void;
  onTool: (tool: Tool) => void;
  panel: boolean;
  onPanel: () => void;
}) {
  const { t } = useTranslation("artifacts");
  const { canvas, page, editable } = menu;
  const first = boardsOn(canvas, page?.id)[0]?.file;
  return (
    <InHeader
      alone={alone}
      end={
        <IconButton
          icon="sideRight"
          label={panel ? t("design.hidePanel") : t("design.showPanel")}
          pressed={panel}
          onClick={onPanel}
        />
      }
    >
      <PageMenu {...menu} />
      <div className="flex-1" />
      {history.error ? (
        <small role="alert" className="truncate text-xs text-danger">
          {history.error}
        </small>
      ) : null}
      <IconButton
        icon="undo"
        label={t("design.undo")}
        disabled={!history.canUndo}
        onClick={history.undo}
      />
      <IconButton
        icon="redo"
        label={t("design.redo")}
        disabled={!history.canRedo}
        onClick={history.redo}
      />
      {first ? (
        <IconButton
          icon="expand"
          label={t("design.fullscreen")}
          onClick={() => onFocus(first)}
        />
      ) : null}
      {editable ? (
        <IconButton
          icon="comment"
          label={t("design.comments")}
          pressed={tool === "comment"}
          onClick={() => onTool(tool === "comment" ? "select" : "comment")}
        />
      ) : null}
    </InHeader>
  );
}
