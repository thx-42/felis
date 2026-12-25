import type { BoardSummary } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog, NameField } from "../app-views/form-dialog.tsx";
import { errorText } from "../settings/errors.ts";
import { useChangeBoard } from "./board-queries.ts";

/** Creates a board, or renames the current one. */
export function BoardNameDialog({
  workspaceId,
  current,
  onDone,
  onClose,
}: {
  workspaceId: string;
  /** The board renamed; none for a new one. */
  current?: Pick<BoardSummary, "id" | "name"> | undefined;
  onDone: (boardId: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("rooms");
  const change = useChangeBoard(workspaceId);
  const [name, setName] = useState(current?.name ?? "");
  const canSubmit = name.trim().length > 0;
  return (
    <FormDialog
      title={t(current ? "board.boards.renameTitle" : "board.boards.newTitle")}
      submitLabel={t(current ? "board.boards.rename" : "board.boards.create")}
      canSubmit={canSubmit}
      state={{
        isPending: change.isPending,
        error: change.error ? new Error(errorText(change.error)) : null,
      }}
      onSubmit={() =>
        change.mutate(
          current
            ? {
                kind: "update",
                boardId: current.id,
                body: { name: name.trim() },
              }
            : { kind: "create", body: { name: name.trim() } },
          {
            onSuccess: ({ boards }) =>
              onDone(current?.id ?? boards.at(-1)?.id ?? ""),
          },
        )
      }
      onClose={onClose}
    >
      <NameField
        label={t("board.boards.name")}
        value={name}
        onChange={setName}
        maxLength={60}
      />
    </FormDialog>
  );
}

/** Deletes the current board, with its columns and cards. */
export function BoardDeleteDialog({
  workspaceId,
  current,
  cards,
  onDone,
  onClose,
}: {
  workspaceId: string;
  current: Pick<BoardSummary, "id" | "name">;
  cards: number;
  onDone: (boardId: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("rooms");
  const change = useChangeBoard(workspaceId);
  return (
    <FormDialog
      danger
      title={t("board.boards.deleteTitle", { name: current.name })}
      submitLabel={t("board.boards.delete")}
      state={{
        isPending: change.isPending,
        error: change.error ? new Error(errorText(change.error)) : null,
      }}
      onSubmit={() =>
        change.mutate(
          { kind: "delete", boardId: current.id },
          { onSuccess: ({ boards }) => onDone(boards[0]?.id ?? "") },
        )
      }
      onClose={onClose}
    >
      <p className="text-sm">
        {t("board.boards.deleteHelp", { count: cards })}
      </p>
    </FormDialog>
  );
}
