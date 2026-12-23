import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useDesktop } from "../kit/device.ts";
import { cn } from "../lib/cn.ts";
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
      className={cn("m-ig", pressed && "m-on")}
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
  <header className="m-sth">{children}</header>
);

/** Pages, history, full screen, export and the panel, in the studio's bar. */
export function DesignHeader({
  history,
  onFocus,
  panel,
  onPanel,
  exportMenu,
  ...menu
}: PageMenuProps & {
  history: DesignHistory;
  onFocus: (file: string | undefined) => void;
  panel: boolean;
  onPanel: () => void;
  exportMenu?: ReactNode;
}) {
  const { t } = useTranslation("artifacts");
  const { canvas, page } = menu;
  const desktop = useDesktop();
  const first = boardsOn(canvas, page?.id)[0]?.file;
  const steps = (
    <>
      {history.error ? (
        <small role="alert" className="m-err-text">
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
    </>
  );
  if (!desktop) {
    return (
      <div className="m-flx m-mkpages">
        <PageMenu {...menu} />
        <span className="m-gr" />
        {steps}
      </div>
    );
  }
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
      {steps}
      {first ? (
        <IconButton
          icon="expand"
          label={t("design.fullscreen")}
          onClick={() => onFocus(first)}
        />
      ) : null}
      {exportMenu}
    </InHeader>
  );
}
