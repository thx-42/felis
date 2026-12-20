import type {
  Circle,
  PersonCardDetail,
  PersonCardSummary,
} from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog, fieldClass } from "../app-views/form-dialog.tsx";
import { cn } from "../lib/cn.ts";
import { peopleError } from "./people-errors.ts";
import {
  useDeleteCard,
  useMergeCard,
  useUpdateCard,
} from "./people-queries.ts";

/** « Fusionner avec… »: pick another card, then the current one merges into it. */
export function MergeDialog({
  workspaceId,
  card,
  cards,
  circles,
  onClose,
  onMerged,
}: {
  workspaceId: string;
  card: PersonCardDetail;
  cards: readonly PersonCardSummary[];
  circles: readonly Circle[];
  onClose: () => void;
  onMerged: (cardId: string) => void;
}) {
  const { t } = useTranslation("people");
  const merge = useMergeCard(workspaceId, card.id);
  const [selected, setSelected] = useState("");
  const others = cards.filter((other) => other.id !== card.id);
  const circleName = (id: string) =>
    circles.find((circle) => circle.id === id)?.name ?? "";
  const submit = () =>
    merge.mutate(
      { into: selected },
      { onSuccess: (detail) => onMerged(detail.id) },
    );
  return (
    <FormDialog
      title={t("dialogs.mergeTitle")}
      submitLabel={t("dialogs.mergeSubmit")}
      canSubmit={selected !== ""}
      state={{
        isPending: merge.isPending,
        error: merge.error ? peopleError(merge.error, t) : null,
      }}
      onSubmit={submit}
      onClose={onClose}
    >
      <p className="t2 text-sm leading-relaxed">
        {t("dialogs.mergeHint", { name: card.name })}
      </p>
      {others.length === 0 ? (
        <p className="t3 text-sm">{t("dialogs.mergeNone")}</p>
      ) : (
        <fieldset className="flex flex-col gap-1">
          <legend className="label">{t("dialogs.mergePick")}</legend>
          <div className="flex max-h-64 flex-col divide-y divide-line overflow-y-auto rounded-lg border border-line bg-surface">
            {others.map((other) => (
              <button
                key={other.id}
                type="button"
                aria-pressed={selected === other.id}
                onClick={() => setSelected(other.id)}
                className={cn(
                  "flex items-center gap-2 px-3 py-2 text-left text-sm hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                  selected === other.id && "bg-hover",
                )}
              >
                <span className="min-w-0 flex-1 truncate">{other.name}</span>
                <span className="text-xs text-ink-3">
                  {circleName(other.circleId)}
                </span>
                {selected === other.id ? (
                  <span aria-hidden="true" className="text-accent">
                    ✓
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        </fieldset>
      )}
    </FormDialog>
  );
}

/** « Modifier » on a member's card: only the name changes. */
export function RenameDialog({
  workspaceId,
  card,
  onClose,
}: {
  workspaceId: string;
  card: PersonCardDetail;
  onClose: () => void;
}) {
  const { t } = useTranslation("people");
  const update = useUpdateCard(workspaceId, card.id);
  const [name, setName] = useState(card.name);
  const trimmed = name.trim();
  const submit = () => update.mutate({ name: trimmed }, { onSuccess: onClose });
  return (
    <FormDialog
      title={t("dialogs.renameTitle")}
      submitLabel={t("dialogs.renameSubmit")}
      canSubmit={trimmed !== "" && trimmed !== card.name}
      state={{
        isPending: update.isPending,
        error: update.error ? peopleError(update.error, t) : null,
      }}
      onSubmit={submit}
      onClose={onClose}
    >
      <label className="label flex flex-col gap-1">
        {t("dialogs.cardName")}
        <input
          className={fieldClass}
          value={name}
          onChange={(event) => setName(event.target.value)}
          autoComplete="off"
        />
      </label>
    </FormDialog>
  );
}

/** « Supprimer »: only an entity card, after a confirmation. */
export function DeleteDialog({
  workspaceId,
  card,
  onClose,
  onDeleted,
}: {
  workspaceId: string;
  card: PersonCardDetail;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const { t } = useTranslation("people");
  const remove = useDeleteCard(workspaceId, card.id);
  return (
    <FormDialog
      title={t("dialogs.deleteTitle", { name: card.name })}
      submitLabel={t("dialogs.deleteSubmit")}
      danger
      state={{
        isPending: remove.isPending,
        error: remove.error ? peopleError(remove.error, t) : null,
      }}
      onSubmit={() => remove.mutate(undefined, { onSuccess: onDeleted })}
      onClose={onClose}
    >
      <p className="t2 text-sm leading-relaxed">{t("dialogs.deleteBody")}</p>
    </FormDialog>
  );
}
