import type { Sidebar } from "@felis/shared";
import { Link, useRouterState } from "@tanstack/react-router";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { WorkspaceSettingsButton } from "../manage/settings-link.tsx";
import { Glyph } from "../shell/glyphs.tsx";
import { sideLinkClass, wovenClass } from "../ui/woven.ts";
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
  const { t } = useTranslation(["rooms", "people"]);
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  const peopleHere = pathname === `/w/${workspaceId}/people`;
  return (
    <div
      className="flex min-h-full flex-col bg-(--sidebar)"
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
        <SpaceLinks workspaceId={workspaceId} />
        <Link
          to="/w/$workspaceId/people"
          params={{ workspaceId }}
          aria-current={peopleHere ? "page" : undefined}
          className={cn(sideLinkClass, "px-2.5")}
        >
          <Glyph name="people" />
          <span className="truncate">{t("people:title")}</span>
        </Link>
        <RoomGroups workspaceId={workspaceId} sidebar={sidebar} />
      </nav>
    </div>
  );
}
