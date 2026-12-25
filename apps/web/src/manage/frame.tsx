import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useDesktop } from "../kit/device.ts";
import { Icon } from "../kit/icon.tsx";
import { PageHead } from "../kit/page.tsx";
import { SpacePage } from "../shell/space-page.tsx";

/**
 * Settings: the list at the left and the page beside it; on a phone, the list, then the
 * page chosen with a way back.
 */
export function SettingsFrame({
  workspaceId,
  label,
  title,
  list,
  open,
  above,
  children,
}: {
  workspaceId: string | undefined;
  label: string;
  /** Above the list, on a phone. */
  title: ReactNode;
  list: ReactNode;
  /** The way back from the list itself. */
  above?: ReactNode;
  /** On a phone: whether a page was chosen. */
  open: boolean;
  children: ReactNode;
}) {
  const desktop = useDesktop();
  const nav = (className: string) => (
    <nav aria-label={label} className={className}>
      {desktop ? above : null}
      {list}
    </nav>
  );
  return (
    <SpacePage workspaceId={workspaceId ?? ""}>
      {desktop ? (
        <div className="m-setg">
          {nav("m-sl")}
          <div>{children}</div>
        </div>
      ) : open ? (
        children
      ) : (
        <>
          {above}
          <PageHead title={title} />
          {nav("m-set")}
        </>
      )}
    </SpacePage>
  );
}

/** The way back to the list, on a phone. */
export function BackButton({
  label,
  onBack,
}: {
  label?: string;
  onBack: () => void;
}) {
  const { t } = useTranslation("settings");
  return (
    <button type="button" className="m-ws m-backto" onClick={onBack}>
      <Icon name="back" />
      {label ?? t("screen.title")}
    </button>
  );
}

/** A page: its title, then what it sets, with room for the save bar. */
export function SettingsPane({
  title,
  back,
  onBack,
  badge,
  actions,
  tabs,
  children,
}: {
  title: string;
  /** Where the way back leads, when it is not the list; it then shows on a computer too. */
  back?: string | undefined;
  onBack: () => void;
  badge?: ReactNode;
  actions?: ReactNode;
  /** The parts of the page, side by side. */
  tabs?: ReactNode;
  children: ReactNode;
}) {
  const desktop = useDesktop();
  return (
    <div className="m-stg m-set">
      {desktop && back === undefined ? null : (
        <BackButton {...(back && { label: back })} onBack={onBack} />
      )}
      <div className="m-stgh">
        {badge}
        <h1>{title}</h1>
        {actions}
      </div>
      {tabs}
      {children}
    </div>
  );
}
