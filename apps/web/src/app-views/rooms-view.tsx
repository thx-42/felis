import type { Sidebar, Workspace } from "@felis/shared";
import type { CSSProperties } from "react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { TodayLink } from "../dms/today-link.tsx";
import { CommandPalette } from "../shell/command-palette.tsx";
import { Glyph } from "../shell/glyphs.tsx";
import { SpaceLinks } from "../workflows/space-links.tsx";
import { CreateMenu } from "./create-menu.tsx";
import { RoomGroups } from "./room-groups.tsx";
import { WorkspaceMenu } from "./workspace-menu.tsx";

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
  const { t } = useTranslation(["rooms", "shell"]);
  const color = workspaces.find(
    (workspace) => workspace.id === workspaceId,
  )?.color;
  return (
    <div className="flex flex-1 flex-col">
      <header
        className="relative flex h-[60px] flex-none items-center gap-1 overflow-hidden pl-3 pr-1.5"
        style={color === undefined ? {} : ({ "--ws": color } as CSSProperties)}
      >
        <span aria-hidden="true" className="fade fade-right o-25" />
        <WorkspaceMenu workspaces={workspaces} workspaceId={workspaceId} />
        <button
          type="button"
          className="icon-btn relative !size-[var(--touch)] flex-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          aria-label={t("shell:search.open")}
          onClick={() => setSearch(true)}
        >
          <Glyph name="search" className="size-5" />
        </button>
        <CreateMenu
          withWorkspace
          workspaceId={workspaceId}
          className="relative !size-[var(--touch)] flex-none"
        />
        <CommandPalette open={search} onClose={() => setSearch(false)} />
      </header>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <nav
          aria-label={t("navLabel")}
          className="flex flex-col gap-[18px] px-3 pb-4 pt-1.5"
        >
          <TodayLink workspaceId={workspaceId} />
          <RoomGroups workspaceId={workspaceId} sidebar={sidebar} />
          <SpaceLinks workspaceId={workspaceId} withToday={false} phoneHome />
        </nav>
      </div>
    </div>
  );
}
