import type { Board } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog, NameField } from "../app-views/form-dialog.tsx";
import { Box, IconTile } from "../kit/bits.tsx";
import { Row, RowButton } from "../kit/row.tsx";
import { Sheet } from "../kit/sheet.tsx";
import { errorText } from "../settings/errors.ts";
import { BoardDeleteDialog, BoardNameDialog } from "./board-dialogs.tsx";
import { useBoard, useChangeCard, useChangeColumn } from "./board-queries.ts";
import { ColumnDeleteDialog, ColumnEditDialog } from "./column-dialogs.tsx";

type Props = { workspaceId: string; board: Board };
type Open =
  | { kind: "rename" | "add" | "archived" | "delete" }
  | { kind: "column" | "dropColumn"; columnId: string };

function AddColumnDialog({
  workspaceId,
  board,
  onClose,
}: Props & { onClose: () => void }) {
  const { t } = useTranslation("rooms");
  const change = useChangeColumn(workspaceId);
  const [name, setName] = useState("");
  return (
    <FormDialog
      title={t("board.addColumn")}
      submitLabel={t("board.addSend")}
      canSubmit={name.trim() !== ""}
      state={change}
      onSubmit={() =>
        change.mutate(
          {
            kind: "create",
            boardId: board.id,
            body: { name: name.trim(), description: "" },
          },
          { onSuccess: onClose },
        )
      }
      onClose={onClose}
    >
      <NameField
        label={t("board.newColumn")}
        value={name}
        onChange={setName}
        maxLength={40}
      />
    </FormDialog>
  );
}

/** The archived cards of the board, each one restorable. */
function Archived({
  workspaceId,
  board,
  onClose,
}: Props & { onClose: () => void }) {
  const { t } = useTranslation(["rooms", "common"]);
  const query = useBoard(workspaceId, board.id, true);
  const change = useChangeCard(workspaceId);
  const error = query.error ?? change.error;
  const cards = query.data?.cards;
  return (
    <Sheet title={t("board.showArchived")} onClose={onClose}>
      {error ? (
        <p role="alert" className="mb-2 text-sm text-danger">
          {errorText(error)}
        </p>
      ) : null}
      {cards === undefined || cards.length === 0 ? (
        <p className="m-emp">
          {t(cards ? "board.archivedEmpty" : "common:loading")}
        </p>
      ) : (
        <Box>
          {cards.map((card) => (
            <Row
              key={card.id}
              title={card.title}
              text={board.columns.find(({ id }) => id === card.columnId)?.name}
              aside={
                <button
                  type="button"
                  className="m-bt m-sm"
                  disabled={change.isPending}
                  onClick={() =>
                    change.mutate({
                      kind: "update",
                      cardId: card.id,
                      body: { archived: false },
                    })
                  }
                >
                  {t("board.restore")}
                </button>
              }
            />
          ))}
        </Box>
      )}
    </Sheet>
  );
}

/** What was opened from the settings, over them. */
function Opened({
  open,
  workspaceId,
  board,
  onOpen,
  onGone,
}: Props & {
  open: Open | undefined;
  onOpen: (open: Open | undefined) => void;
  onGone: (boardId: string) => void;
}) {
  if (open === undefined) return null;
  const onClose = () => onOpen(undefined);
  const common = { workspaceId, board, onClose };
  switch (open.kind) {
    case "rename":
      return <BoardNameDialog {...common} current={board} onDone={onClose} />;
    case "add":
      return <AddColumnDialog {...common} />;
    case "archived":
      return <Archived {...common} />;
    case "delete":
      return (
        <BoardDeleteDialog
          {...common}
          current={board}
          cards={board.cards.length}
          onDone={onGone}
        />
      );
    default: {
      const column = board.columns.find(({ id }) => id === open.columnId);
      if (!column) return null;
      return open.kind === "column" ? (
        <ColumnEditDialog
          {...common}
          column={column}
          onDelete={() => onOpen({ kind: "dropColumn", columnId: column.id })}
        />
      ) : (
        <ColumnDeleteDialog {...common} column={column} />
      );
    }
  }
}

/** Everything that sets one board: its name, its columns, what was put away. */
export function BoardSettings({
  workspaceId,
  board,
  only,
  onClose,
  onGone,
}: Props & {
  /** The last board stays: a space always has one. */
  only: boolean;
  onClose: () => void;
  onGone: (boardId: string) => void;
}) {
  const { t } = useTranslation("rooms");
  const [open, setOpen] = useState<Open>();
  return (
    <Sheet title={t("board.boards.settingsTitle")} onClose={onClose}>
      <Box>
        <RowButton
          title={t("board.boards.name")}
          text={board.name}
          onClick={() => setOpen({ kind: "rename" })}
        />
      </Box>
      <Box title={t("board.columns")}>
        {board.columns.map((column) => (
          <RowButton
            key={column.id}
            title={column.name}
            text={column.description || t("board.noDescription")}
            onClick={() => setOpen({ kind: "column", columnId: column.id })}
          />
        ))}
        <RowButton
          lead={<IconTile name="plus" />}
          title={t("board.addColumn")}
          chevron={false}
          onClick={() => setOpen({ kind: "add" })}
        />
      </Box>
      <Box className="mt-[13px]">
        <RowButton
          title={t("board.showArchived")}
          onClick={() => setOpen({ kind: "archived" })}
        />
        <RowButton
          title={t("board.boards.delete")}
          text={only ? t("board.boards.lastBoard") : undefined}
          disabled={only}
          onClick={() => setOpen({ kind: "delete" })}
        />
      </Box>
      <Opened {...{ open, workspaceId, board, onGone }} onOpen={setOpen} />
    </Sheet>
  );
}
