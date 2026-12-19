import type { Workspace } from "@felis/shared";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { icons } from "../manage/icons.ts";
import { usePeople } from "../manage/queries.ts";
import { sectionsFor } from "../manage/workspace-sections.ts";
import { NeedsBadge, useNeedsBySpace } from "../panel/needs-badge.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { WorkspaceFace } from "../ui/workspace-face.tsx";

const itemClass =
  "flex min-h-9 cursor-pointer select-none items-center gap-2.5 rounded-sm px-2.5 text-sm outline-none data-[highlighted]:bg-hover data-[highlighted]:text-ink";

function ChevronDown() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="size-4 flex-none text-ink-3"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

function Badge({ workspace }: { workspace: Workspace }) {
  const background = workspace.color
    ? `linear-gradient(160deg, color-mix(in srgb, ${workspace.color} 70%, white), ${workspace.color})`
    : "linear-gradient(160deg, var(--accent), var(--accent-strong))";
  return (
    <span
      aria-hidden="true"
      style={{ background }}
      className="relative grid size-[34px] flex-none place-items-center overflow-hidden rounded-[10px] text-[15px] font-bold text-white"
    >
      <WorkspaceFace workspace={workspace} />
    </span>
  );
}

function WorkspaceItem({
  workspace,
  active,
  needs,
}: {
  workspace: Workspace;
  active: boolean;
  needs: number;
}) {
  return (
    <DropdownMenu.Item asChild>
      <Link
        to="/w/$workspaceId"
        params={{ workspaceId: workspace.id }}
        aria-current={active ? "page" : undefined}
        className={cn(itemClass, active ? "bg-hover text-ink" : "text-ink-2")}
      >
        <span className="min-w-0 flex-1 truncate">{workspace.name}</span>
        <NeedsBadge count={needs} />
        {active ? (
          <LineIcon
            d="M5 12.5l4.5 4.5L19 7.5"
            className="size-3.5 flex-none text-accent [stroke-width:2.6]"
          />
        ) : null}
      </Link>
    </DropdownMenu.Item>
  );
}

function SettingsItem({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("manage");
  return (
    <DropdownMenu.Item asChild>
      <Link
        to="/w/$workspaceId/settings"
        params={{ workspaceId }}
        aria-label={t("workspaceTitle")}
        className={cn(itemClass, "text-ink-2")}
      >
        <LineIcon d={icons.settings} className="size-4 flex-none text-ink-3" />
        <span className="min-w-0 flex-1 truncate">{t("workspaceTitle")}</span>
      </Link>
    </DropdownMenu.Item>
  );
}

/** The compact workspace chooser of a phone's home, with its settings inside. */
export function WorkspaceMenu({
  workspaces,
  workspaceId,
}: {
  workspaces: readonly Workspace[];
  workspaceId: string;
}) {
  const { t } = useTranslation("rooms");
  const people = usePeople(workspaceId);
  const canSettings =
    people !== undefined && sectionsFor(people.book, people.self).length > 0;
  const current = workspaces.find((workspace) => workspace.id === workspaceId);
  const needs = useNeedsBySpace();
  if (current === undefined) return null;
  // On the closed chooser: what waits in the spaces not on screen.
  const elsewhere = workspaces.reduce(
    (total, entry) =>
      entry.id === workspaceId ? total : total + (needs[entry.id] ?? 0),
    0,
  );
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger
        aria-label={`${t("workspacePicker.label")} : ${current.name}`}
        className="relative flex min-h-[var(--touch)] min-w-0 flex-1 items-center gap-2.5 rounded-sm pr-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <Badge workspace={current} />
        <span className="min-w-0 truncate text-[17px] font-semibold text-ink">
          {current.name}
        </span>
        <NeedsBadge count={elsewhere} />
        <ChevronDown />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={4}
          className="pop z-30 min-w-56 max-w-[min(20rem,calc(100vw-1rem))] p-1 text-ink"
        >
          {workspaces.map((workspace) => (
            <WorkspaceItem
              key={workspace.id}
              workspace={workspace}
              active={workspace.id === workspaceId}
              needs={needs[workspace.id] ?? 0}
            />
          ))}
          {canSettings ? (
            <>
              <DropdownMenu.Separator className="my-1 h-px bg-line" />
              <SettingsItem workspaceId={workspaceId} />
            </>
          ) : null}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
