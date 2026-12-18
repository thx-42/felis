import type { Sidebar } from "@felis/shared";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { TodayLink } from "../dms/today.tsx";
import { WorkspaceSettingsButton } from "../manage/settings-link.tsx";
import { wovenClass } from "../ui/woven.ts";
import { SpaceLinks } from "../workflows/space-links.tsx";
import { CreateMenu } from "./create-menu.tsx";
import { RoomGroups } from "./room-groups.tsx";

export function WorkspaceSidebar({
  workspaceId,
  workspaceName,
  workspaceColor,
  sidebar,
}: {
  workspaceId: string;
  workspaceName: string;
  /** Faded behind the name (D-146). */
  workspaceColor?: string | undefined;
  sidebar: Sidebar | undefined;
}) {
  const { t } = useTranslation("rooms");
  return (
    <div
      className="flex min-h-full flex-col bg-panel"
      style={
        workspaceColor ? ({ "--ws": workspaceColor } as CSSProperties) : {}
      }
    >
      <header
        className={`${wovenClass} flex h-14 flex-none items-center gap-2 border-b border-line pl-3.5 pr-2.5`}
      >
        <h2 className="min-w-0 flex-1 truncate text-[15px] font-semibold tracking-[-0.01em]">
          {workspaceName}
        </h2>
        <WorkspaceSettingsButton workspaceId={workspaceId} />
        <CreateMenu workspaceId={workspaceId} />
      </header>
      <nav
        aria-label={t("navLabel")}
        className="flex flex-1 flex-col gap-4 px-2 py-3"
      >
        <TodayLink />
        <SpaceLinks workspaceId={workspaceId} />
        <RoomGroups workspaceId={workspaceId} sidebar={sidebar} />
      </nav>
    </div>
  );
}
