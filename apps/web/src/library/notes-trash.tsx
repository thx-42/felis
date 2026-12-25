import type { TrashedNote } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { BackButton } from "../kit/back.tsx";
import { Icon } from "../kit/icon.tsx";
import { Row } from "../kit/row.tsx";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import type { LibraryScope } from "./queries.ts";
import {
  useEmptyTrash,
  usePurgeTrashNote,
  useRestoreTrashNote,
  useTrashNotes,
} from "./trash-queries.ts";

function TrashRow({
  note,
  busy,
  onRestore,
  onPurge,
}: {
  note: TrashedNote;
  busy: boolean;
  onRestore: () => void;
  onPurge: () => void;
}) {
  const { t, i18n } = useTranslation("rooms");
  const date = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: "long",
  }).format(new Date(note.deletedAt));
  return (
    <Row
      className="flex-wrap"
      lead={<Icon name="note" />}
      title={note.title}
      text={t("notes.trash.deletedOn", { date })}
      aside={
        <div className="ml-auto flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            aria-label={t("notes.trash.restoreOne", { title: note.title })}
            onClick={onRestore}
          >
            {t("notes.trash.restore")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-danger"
            disabled={busy}
            aria-label={t("notes.trash.purgeOne", { title: note.title })}
            onClick={onPurge}
          >
            {t("notes.trash.purge")}
          </Button>
        </div>
      }
    />
  );
}

/** The notes in the trash, with their date, restore and permanent removal. */
export function NotesTrash({
  scope,
  onBack,
}: {
  scope: LibraryScope;
  onBack: () => void;
}) {
  const { t } = useTranslation(["rooms", "common"]);
  const list = useTrashNotes(scope);
  const restore = useRestoreTrashNote(scope);
  const purge = usePurgeTrashNote(scope);
  const empty = useEmptyTrash(scope);
  const notes = list.data?.notes;
  const error =
    list.error ?? restore.error ?? purge.error ?? empty.error ?? null;
  const busy = restore.isPending || purge.isPending || empty.isPending;
  const purgeOne = (note: TrashedNote) => {
    if (window.confirm(t("notes.trash.purgeConfirm", { title: note.title }))) {
      purge.mutate(note.id);
    }
  };
  const emptyIt = () => {
    if (window.confirm(t("notes.trash.emptyConfirm"))) empty.mutate();
  };
  return (
    <>
      <BackButton onClick={onBack}>{t("library.tabs.notes")}</BackButton>
      <h2 className="m-sub">{t("notes.trash.title")}</h2>
      <p className="m-hint2">{t("notes.trash.hint")}</p>
      {error ? (
        <p role="alert" className="text-danger">
          {errorText(error)}
        </p>
      ) : null}
      {notes === undefined ? (
        error ? null : (
          <p className="m-emp">{t("common:loading")}</p>
        )
      ) : notes.length === 0 ? (
        <p className="m-emp">{t("notes.trash.empty")}</p>
      ) : (
        <>
          <div className="m-rooms">
            {notes.map((note) => (
              <TrashRow
                key={note.id}
                note={note}
                busy={busy}
                onRestore={() => restore.mutate(note.id)}
                onPurge={() => purgeOne(note)}
              />
            ))}
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="mt-[13px] self-start text-danger"
            disabled={busy}
            onClick={emptyIt}
          >
            {t("notes.trash.emptyAction")}
          </Button>
        </>
      )}
    </>
  );
}
