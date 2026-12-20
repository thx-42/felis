import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNewAgent } from "../birth/new-agent.tsx";
import { PlusIcon } from "../ui/plus-icon.tsx";
import { NewWorkspaceDialog } from "./add-workspace.tsx";
import { ButtonMenu, type MenuEntry } from "./menu.tsx";
import { RoomDialog, type RoomDialogRequest } from "./room-dialog.tsx";

/** The "+" of the sidebar: a room, an agent or a category. */
export function CreateMenu({
  workspaceId,
  withWorkspace = false,
  className = "icon-btn relative",
}: {
  workspaceId: string;
  withWorkspace?: boolean;
  className?: string;
}) {
  const { t } = useTranslation(["rooms", "shell"]);
  const [request, setRequest] = useState<RoomDialogRequest>();
  const [creating, setCreating] = useState(false);
  const newAgent = useNewAgent();
  const entries: MenuEntry[] = [
    {
      label: t("createMenu.room"),
      onSelect: () => setRequest({ kind: "room", categoryId: null }),
    },
    {
      label: t("createMenu.agent"),
      onSelect: () => newAgent(workspaceId),
    },
    {
      label: t("createMenu.category"),
      onSelect: () => setRequest({ kind: "category" }),
    },
  ];
  if (withWorkspace)
    entries.push({
      label: t("shell:newWorkspace.title"),
      onSelect: () => setCreating(true),
    });
  return (
    <>
      <ButtonMenu
        label={t("createMenu.label")}
        entries={entries}
        className={`${className} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent`}
      >
        <PlusIcon />
      </ButtonMenu>
      {creating && <NewWorkspaceDialog onClose={() => setCreating(false)} />}
      <RoomDialog
        workspaceId={workspaceId}
        request={request}
        onClose={() => setRequest(undefined)}
      />
    </>
  );
}
