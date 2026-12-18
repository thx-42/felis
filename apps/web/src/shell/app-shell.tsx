import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";

export function AppShell({
  rail,
  sidebar,
  main,
  footer,
  members,
  membersLabel,
  tabBar,
  banner,
}: {
  rail: ReactNode;
  /** Without it, the rail stays and the page takes the rest (the IDE). */
  sidebar?: ReactNode;
  /** Pinned under the sidebar: the version to install, when there is one. */
  footer?: ReactNode;
  main: ReactNode;
  members?: ReactNode;
  /** What the right column holds, when it is not the member list. */
  membersLabel?: string;
  tabBar?: ReactNode;
  /** Across the top on a phone only, where the rail is hidden. */
  banner?: ReactNode;
}) {
  const { t } = useTranslation("shell");
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-bg text-ink">
      {banner === undefined ? null : <div className="md:hidden">{banner}</div>}
      <div
        className={cn(
          "flex min-h-0 flex-1 flex-col md:grid",
          sidebar === undefined
            ? "md:grid-cols-[68px_minmax(0,1fr)]"
            : "md:grid-cols-[68px_256px_minmax(0,1fr)]",
          members !== undefined &&
            "lg:grid-cols-[68px_256px_minmax(0,1fr)_240px]",
        )}
      >
        <div className="hidden min-h-0 md:block">{rail}</div>
        {sidebar === undefined ? null : (
          <div className="hidden min-h-0 flex-col border-r border-line bg-panel md:flex">
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
              {sidebar}
            </div>
            {footer}
          </div>
        )}
        <div
          className={cn(
            "flex min-h-0 flex-1 flex-col overflow-y-auto",
            tabBar !== undefined &&
              "pb-[calc(3.5rem+env(safe-area-inset-bottom))] md:pb-0",
          )}
        >
          {main}
        </div>
        {members === undefined ? null : (
          <aside
            aria-label={membersLabel ?? t("members")}
            className="hidden min-h-0 overflow-y-auto border-l border-line bg-panel lg:block"
          >
            {members}
          </aside>
        )}
      </div>
      {tabBar === undefined ? null : (
        <div className="fixed inset-x-0 bottom-0 z-10 bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
          {tabBar}
        </div>
      )}
    </div>
  );
}
