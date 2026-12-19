import type { Sidebar } from "@felis/shared";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { WorkspaceSettingsButton } from "../manage/settings-link.tsx";
import { useMe } from "../onboarding/queries.ts";
import { WorkspaceFace } from "../ui/workspace-face.tsx";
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
  const workspace = useMe().data?.workspaces.find(
    (entry) => entry.id === workspaceId,
  );
  return (
    <div
      className="flex min-h-full flex-col bg-panel"
      style={
        workspaceColor ? ({ "--ws": workspaceColor } as CSSProperties) : {}
      }
    >
      <header
        className={`${wovenClass} flex h-[76px] flex-none items-center gap-2.5 border-b border-line pl-[18px] pr-3.5`}
      >
        {workspace ? (
          <span
            aria-hidden="true"
            className="relative grid size-10 flex-none place-items-center overflow-hidden rounded-md bg-raised text-base font-semibold"
          >
            <WorkspaceFace workspace={workspace} />
          </span>
        ) : null}
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold tracking-[-0.01em]">
            {workspaceName}
          </h2>
          <p className="text-xs text-ink-3">{t("spaces.workspace")}</p>
        </div>
        <WorkspaceSettingsButton workspaceId={workspaceId} />
        <CreateMenu workspaceId={workspaceId} />
      </header>
      <nav
        aria-label={t("navLabel")}
        className="flex flex-1 flex-col gap-4 px-2.5 py-3"
      >
        <SpaceLinks workspaceId={workspaceId} />
        <RoomGroups workspaceId={workspaceId} sidebar={sidebar} />
      </nav>
    </div>
  );
}
