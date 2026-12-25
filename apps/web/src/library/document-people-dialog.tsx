import type { DocumentDetail, PersonCardSummary } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { usePersonCards } from "../people/people-queries.ts";
import { errorText } from "../settings/errors.ts";
import { useSetDocumentPeople } from "./document-queries.ts";
import type { LibraryScope } from "./queries.ts";

function CardChecklist({
  cards,
  selected,
  onToggle,
}: {
  cards: readonly PersonCardSummary[];
  selected: readonly string[];
  onToggle: (cardId: string) => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <fieldset className="flex flex-col gap-[5px]">
      <legend className="label">{t("library.files.peoplePick")}</legend>
      <div className="flex max-h-64 flex-col divide-y divide-line overflow-y-auto rounded-lg border border-line bg-surface">
        {cards.map((card) => (
          <label
            key={card.id}
            className="flex cursor-pointer items-center gap-2 px-[13px] py-2 text-sm"
          >
            <input
              type="checkbox"
              value={card.id}
              checked={selected.includes(card.id)}
              onChange={() => onToggle(card.id)}
            />
            <span className="min-w-0 flex-1 truncate">{card.name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function DialogBody({
  cards,
  selected,
  onToggle,
}: {
  cards: readonly PersonCardSummary[] | undefined;
  selected: readonly string[];
  onToggle: (cardId: string) => void;
}) {
  const { t } = useTranslation(["rooms", "common"]);
  if (cards === undefined) {
    return <p className="t3 text-sm">{t("common:loading")}</p>;
  }
  if (cards.length === 0) {
    return <p className="t3 text-sm">{t("library.files.peopleDialogEmpty")}</p>;
  }
  return (
    <CardChecklist cards={cards} selected={selected} onToggle={onToggle} />
  );
}

/** « Modifier » on a document: pick the cards it belongs to. */
export function DocumentPeopleDialog({
  workspaceId,
  scope,
  doc,
  onClose,
}: {
  workspaceId: string;
  scope: LibraryScope;
  doc: DocumentDetail;
  onClose: () => void;
}) {
  const { t } = useTranslation(["rooms", "common"]);
  const list = usePersonCards(workspaceId);
  const update = useSetDocumentPeople(scope, doc.path);
  const [selected, setSelected] = useState<string[]>(() =>
    doc.people.map((person) => person.cardId),
  );
  const toggle = (cardId: string) =>
    setSelected((current) =>
      current.includes(cardId)
        ? current.filter((id) => id !== cardId)
        : [...current, cardId],
    );
  const submit = () => update.mutate(selected, { onSuccess: onClose });
  const error = list.isError
    ? new Error(errorText(list.error))
    : update.isError
      ? new Error(errorText(update.error))
      : null;
  return (
    <FormDialog
      title={t("library.files.peopleEditTitle", {
        name: doc.title ?? doc.name,
      })}
      submitLabel={t("library.files.peopleSave")}
      state={{ isPending: update.isPending, error }}
      onSubmit={submit}
      onClose={onClose}
    >
      <DialogBody
        cards={list.data?.cards}
        selected={selected}
        onToggle={toggle}
      />
    </FormDialog>
  );
}
