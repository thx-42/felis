import type { Board, BoardColumn } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog, NameField } from "../app-views/form-dialog.tsx";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { Select } from "../ui/select.tsx";
import { useChangeColumn } from "./board-queries.ts";

/** A column's name and the description agents read before filing a card. */
export function ColumnEditDialog({
  workspaceId,
  column,
  onDelete,
  onClose,
}: {
  workspaceId: string;
  column: BoardColumn;
  onDelete: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("rooms");
  const change = useChangeColumn(workspaceId);
  const [name, setName] = useState(column.name);
  const [description, setDescription] = useState(column.description);
  const canSubmit = name.trim().length > 0 && description.length <= 500;
  return (
    <FormDialog
      extra={
        <Button variant="danger" onClick={onDelete}>
          {t("board.column.delete")}
        </Button>
      }
      title={t("board.editColumn.title")}
      submitLabel={t("board.editColumn.submit")}
      canSubmit={canSubmit}
      state={{
        isPending: change.isPending,
        error: change.error ? new Error(errorText(change.error)) : null,
      }}
      onSubmit={() => {
        if (!canSubmit) return;
        change.mutate(
          {
            kind: "update",
            columnId: column.id,
            body: {
              name: name.trim(),
              description: description.trim(),
            },
          },
          { onSuccess: onClose },
        );
      }}
      onClose={onClose}
    >
      <NameField
        label={t("board.editColumn.name")}
        value={name}
        onChange={setName}
        maxLength={40}
      />
      <label className="field">
        <span className="label">{t("board.editColumn.description")}</span>
        <textarea
          aria-label={t("board.editColumn.description")}
          placeholder={t("board.editColumn.descriptionPlaceholder")}
          value={description}
          maxLength={500}
          rows={4}
          onChange={(event) => setDescription(event.target.value)}
          className="textarea"
        />
      </label>
      <p className="t3 text-xs">{t("board.editColumn.descriptionHelp")}</p>
    </FormDialog>
  );
}

/** Deletes a column; its cards go to the column chosen here. */
export function ColumnDeleteDialog({
  workspaceId,
  board,
  column,
  onClose,
}: {
  workspaceId: string;
  board: Board;
  column: BoardColumn;
  onClose: () => void;
}) {
  const { t } = useTranslation("rooms");
  const change = useChangeColumn(workspaceId);
  const cards = board.cards.filter((card) => card.columnId === column.id);
  const others = board.columns.filter((entry) => entry.id !== column.id);
  const [target, setTarget] = useState(others[0]?.id ?? "");
  const needsTarget = cards.length > 0;
  const canSubmit = !needsTarget || target !== "";
  return (
    <FormDialog
      danger
      title={t("board.deleteColumn.title", { name: column.name })}
      submitLabel={t("board.deleteColumn.submit")}
      canSubmit={canSubmit}
      state={{
        isPending: change.isPending,
        error: change.error ? new Error(errorText(change.error)) : null,
      }}
      onSubmit={() => {
        if (!canSubmit) return;
        change.mutate(
          {
            kind: "delete",
            columnId: column.id,
            body: target === "" ? {} : { moveCardsTo: target },
          },
          { onSuccess: onClose },
        );
      }}
      onClose={onClose}
    >
      <p className="text-sm">
        {t(
          needsTarget
            ? "board.deleteColumn.warning"
            : "board.deleteColumn.emptyWarning",
        )}
      </p>
      {needsTarget ? (
        <div className="field">
          <span className="label">{t("board.deleteColumn.moveTo")}</span>
          <Select
            label={t("board.deleteColumn.moveTo")}
            value={target}
            options={others.map((entry) => ({
              id: entry.id,
              label: entry.name,
            }))}
            onChange={setTarget}
          />
        </div>
      ) : null}
    </FormDialog>
  );
}
