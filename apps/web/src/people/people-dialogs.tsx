import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog, fieldClass } from "../app-views/form-dialog.tsx";
import { peopleError } from "./people-errors.ts";
import { useCreateCard, useCreateCircle } from "./people-queries.ts";

/** « Nouveau cercle »: its name, then the circle appears in the filters. */
export function NewCircleDialog({
  workspaceId,
  onClose,
}: {
  workspaceId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("people");
  const create = useCreateCircle(workspaceId);
  const [name, setName] = useState("");
  const trimmed = name.trim();
  const submit = () => create.mutate({ name: trimmed }, { onSuccess: onClose });
  return (
    <FormDialog
      title={t("dialogs.newCircleTitle")}
      submitLabel={t("dialogs.newCircleSubmit")}
      canSubmit={trimmed !== ""}
      state={{
        isPending: create.isPending,
        error: create.error ? peopleError(create.error, t) : null,
      }}
      onSubmit={submit}
      onClose={onClose}
    >
      <label className="label flex flex-col gap-1">
        {t("dialogs.circleName")}
        <input
          className={fieldClass}
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={t("dialogs.circleNamePlaceholder")}
          autoComplete="off"
        />
      </label>
    </FormDialog>
  );
}

/** « Nouvelle fiche »: a person or a company, created in the default circle. */
export function NewCardDialog({
  workspaceId,
  onClose,
  onCreated,
}: {
  workspaceId: string;
  onClose: () => void;
  onCreated: (cardId: string) => void;
}) {
  const { t } = useTranslation("people");
  const create = useCreateCard(workspaceId);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"person" | "company">("person");
  const trimmed = name.trim();
  const submit = () =>
    create.mutate(
      { kind, name: trimmed },
      { onSuccess: (detail) => onCreated(detail.id) },
    );
  return (
    <FormDialog
      title={t("dialogs.newCardTitle")}
      submitLabel={t("dialogs.newCardSubmit")}
      canSubmit={trimmed !== ""}
      state={{
        isPending: create.isPending,
        error: create.error ? peopleError(create.error, t) : null,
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
          placeholder={t("dialogs.cardNamePlaceholder")}
          autoComplete="off"
        />
      </label>
      <fieldset className="flex flex-col gap-1">
        <legend className="label">{t("dialogs.cardKind")}</legend>
        <div className="seg self-start">
          {(["person", "company"] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={kind === option}
              className={kind === option ? "on" : ""}
              onClick={() => setKind(option)}
            >
              {t(`kinds.${option}`)}
            </button>
          ))}
        </div>
      </fieldset>
    </FormDialog>
  );
}
