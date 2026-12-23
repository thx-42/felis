import type { Board, BoardSummary } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import { BoardNameDialog } from "./board-dialogs.tsx";
import { BoardSettings } from "./board-settings.tsx";

/** The boards of a space, a « + », and what sets the one shown (D-133). */
export function BoardChips({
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
      <fieldset
        className="m-chips m-0 min-w-0 border-0"
        aria-label={t("board.boards.label")}
      >
        {boards.map(({ id, name }) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === board.id}
            className={cn(id === board.id && "m-on")}
            onClick={() => onSelect(id)}
          >
            {name}
          </button>
        ))}
        <button
          type="button"
          aria-label={t("board.boards.new")}
          onClick={() => setOpen("new")}
        >
          <Icon name="plus" />
        </button>
        <button type="button" onClick={() => setOpen("settings")}>
          {t("board.boards.settings")}
        </button>
      </fieldset>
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
