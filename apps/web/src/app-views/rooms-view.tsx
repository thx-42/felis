import type { Sidebar, Workspace } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import type { CSSProperties } from "react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { TodayLink } from "../dms/today.tsx";
import { WorkspaceSettingsButton } from "../manage/settings-link.tsx";
import { CommandPalette } from "../shell/command-palette.tsx";
import { Glyph } from "../shell/glyphs.tsx";
import { Select } from "../ui/select.tsx";
import { SpaceLinks } from "../workflows/space-links.tsx";
import { AddWorkspace } from "./add-workspace.tsx";
import { CreateMenu } from "./create-menu.tsx";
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
  const [search, setSearch] = useState(false);
  const navigate = useNavigate();
  const { t } = useTranslation(["rooms", "shell"]);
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
        <button
          type="button"
          className="icon-btn flex-none"
          aria-label={t("shell:search.open")}
          onClick={() => setSearch(true)}
        >
          <Glyph name="search" />
        </button>
        <CommandPalette open={search} onClose={() => setSearch(false)} />
      </div>
      <nav aria-label={t("navLabel")} className="flex flex-col gap-4 px-3 pt-4">
        <TodayLink />
        <RoomGroups workspaceId={workspaceId} sidebar={sidebar} />
        <SpaceLinks workspaceId={workspaceId} />
      </nav>
      <div className="px-3 pb-4">
        <AddWorkspace className="icon-btn !size-[var(--touch)]" />
      </div>
    </div>
  );
}
