import type { Sidebar, Workspace } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { WorkspaceSettingsButton } from "../manage/settings-link.tsx";
import { Select } from "../ui/select.tsx";
import { SpaceLinks } from "../workflows/space-links.tsx";
import { AddWorkspace } from "./add-workspace.tsx";
import { CreateMenu } from "./create-menu.tsx";
import { MembersList } from "./members-list.tsx";
import { RoomGroups } from "./room-groups.tsx";

export function RoomsView({
  workspaces,
  workspaceId,
  sidebar,
}: {
  workspaces: readonly Workspace[];
  workspaceId: string;
  sidebar: Sidebar | undefined;
}) {
  const navigate = useNavigate();
  const { t } = useTranslation("rooms");
  const color = workspaces.find(
    (workspace) => workspace.id === workspaceId,
  )?.color;
  return (
    <div className="flex flex-1 flex-col">
      <div
        className="ws-tint flex items-end gap-2 border-b border-line px-4 py-4"
        style={color === undefined ? {} : ({ "--ws": color } as CSSProperties)}
      >
        <div className="eyebrow flex min-w-0 flex-1 flex-col gap-1">
          {t("workspacePicker.label")}
          <Select
            label={t("workspacePicker.label")}
            value={workspaceId}
            options={workspaces.map((workspace) => ({
              id: workspace.id,
              label: workspace.name,
            }))}
            onChange={(id) =>
              navigate({ to: "/w/$workspaceId", params: { workspaceId: id } })
            }
            className="text-md font-semibold"
          />
        </div>
        <WorkspaceSettingsButton
          workspaceId={workspaceId}
          className="icon-btn !size-[var(--touch)] flex-none"
        />
        <CreateMenu workspaceId={workspaceId} />
        <AddWorkspace className="icon-btn !size-[var(--touch)] flex-none text-accent" />
      </div>
      <nav aria-label={t("navLabel")} className="flex flex-col gap-4 px-3 pt-4">
        <SpaceLinks workspaceId={workspaceId} />
        <RoomGroups workspaceId={workspaceId} sidebar={sidebar} />
      </nav>
      <div className="px-3 pb-4">
        <MembersList
          members={sidebar?.members ?? []}
          workspaceId={workspaceId}
        />
      </div>
    </div>
  );
}
