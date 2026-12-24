import type { Board, BoardSummary } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ButtonMenu } from "../app-views/menu.tsx";
import { Icon } from "../kit/icon.tsx";
import { BoardNameDialog } from "./board-dialogs.tsx";
import { BoardSettings } from "./board-settings.tsx";

/** The board shown, by its name: a press opens the others, its settings, and a new one (D-133). */
export function BoardPick({
  workspaceId,
  boards,
  board,
  onSelect,
}: {
  workspaceId: string;
  boards: readonly BoardSummary[];
  board: Board;
  onSelect: (boardId: string) => void;
}) {
  const { t } = useTranslation("rooms");
  const [open, setOpen] = useState<"new" | "settings">();
  const close = () => setOpen(undefined);
  return (
    <>
      <ButtonMenu
        label={`${t("board.boards.label")} : ${board.name}`}
        className="m-crumb"
        entries={[
          ...boards.map(({ id, name }) => ({
            id,
            label: name,
            current: id === board.id,
            onSelect: () => onSelect(id),
          })),
          { separator: "actions" },
          {
            label: t("board.boards.settings"),
            onSelect: () => setOpen("settings"),
          },
          {
            label: t("board.boards.new"),
            mark: <Icon name="plus" className="size-4" />,
            onSelect: () => setOpen("new"),
          },
        ]}
      >
        {board.name}
        <Icon name="down" />
      </ButtonMenu>
      {open === "new" ? (
        <BoardNameDialog
          workspaceId={workspaceId}
          onClose={close}
          onDone={(boardId) => {
            close();
            onSelect(boardId);
          }}
        />
      ) : null}
      {open === "settings" ? (
        <BoardSettings
          {...{ workspaceId, board }}
          only={boards.length < 2}
          onClose={close}
          onGone={(boardId) => {
            close();
            onSelect(boardId);
          }}
        />
      ) : null}
    </>
  );
}
