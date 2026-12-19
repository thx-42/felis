import { type Note, notePathSchema } from "@felis/shared";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { NoteEditor } from "./note-editor.tsx";
import { NoteMarkdown } from "./note-markdown.tsx";
import {
  type LibraryScope,
  useRemoveNote,
  useRenameNote,
  useSaveNote,
} from "./queries.ts";

const small = "btn-sm";
type Mode = "view" | "edit" | "rename" | "delete";

function dateOf(iso: string, language: string): string {
  return new Intl.DateTimeFormat(language, { dateStyle: "long" }).format(
    new Date(iso),
  );
}

function Byline({ note }: { note: Note }) {
  const { t, i18n } = useTranslation("rooms");
  const date = dateOf(note.updatedAt, i18n.language);
  return (
    <p className="t3 mb-7 text-[12.5px]">
      {note.modifiedBy === null
        ? t("notes.modified", { date })
        : t("notes.modifiedBy", { name: note.modifiedBy, date })}
    </p>
  );
}

function RenameForm({
  initial,
  busy,
  error,
  onSubmit,
  onCancel,
}: {
  initial: string;
  busy: boolean;
  error: unknown;
  onSubmit: (path: string) => Promise<boolean>;
  onCancel: () => void;
}) {
  const { t } = useTranslation("rooms");
  const [value, setValue] = useState(initial);
  const [invalid, setInvalid] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = notePathSchema.safeParse(value);
    if (!parsed.success) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    await onSubmit(parsed.data);
  };
  return (
    <form className="flex flex-col gap-2" onSubmit={submit}>
      <label className="label flex flex-col gap-1">
        {t("notes.renamePath")}
        <input
          className="input text-sm"
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
      </label>
      {invalid ? (
        <p role="alert" className="text-xs text-danger">
          {t("notes.invalidPath")}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {errorText(error)}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button
          type="submit"
          className={small}
          disabled={busy || value === initial}
        >
          {t("notes.rename")}
        </Button>
        <Button
          type="button"
          variant="ghost"
          className={small}
          onClick={onCancel}
        >
          {t("notes.cancel")}
        </Button>
      </div>
    </form>
  );
}

function DeleteConfirm({
  busy,
  error,
  onConfirm,
  onCancel,
}: {
  busy: boolean;
  error: unknown;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <section className="flex flex-col gap-2 card card-pad border-danger text-sm">
      <p>{t("notes.deleteWarning")}</p>
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {errorText(error)}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button
          variant="danger"
          className={small}
          disabled={busy}
          onClick={onConfirm}
        >
          {t("notes.delete")}
        </Button>
        <Button variant="ghost" className={small} onClick={onCancel}>
          {t("notes.cancel")}
        </Button>
      </div>
    </section>
  );
}

function ViewActions({
  onEdit,
  onRename,
  onDelete,
}: {
  onEdit: () => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Button variant="secondary" className={small} onClick={onEdit}>
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" />
        </svg>
        {t("notes.edit")}
      </Button>
      <Button variant="ghost" className={small} onClick={onRename}>
        {t("notes.rename")}
      </Button>
      <Button variant="ghost" className={small} onClick={onDelete}>
        {t("notes.delete")}
      </Button>
    </div>
  );
}

/** What a human does with a note: edit, rename or delete it. */
function NoteActions({
  scope,
  path,
  mode,
  onMode,
  onEdit,
  onOpen,
  onRemoved,
}: {
  scope: LibraryScope;
  path: string;
  mode: Mode;
  onMode: (mode: Mode) => void;
  onEdit: () => void;
  onOpen: (path: string) => void;
  onRemoved: () => void;
}) {
  const rename = useRenameNote(scope);
  const remove = useRemoveNote(scope);
  const submitRename = async (to: string): Promise<boolean> => {
    try {
      await rename.mutateAsync({ from: path, to });
      onOpen(to);
      return true;
    } catch {
      return false;
    }
  };
  if (mode === "view") {
    return (
      <ViewActions
        onEdit={onEdit}
        onRename={() => onMode("rename")}
        onDelete={() => onMode("delete")}
      />
    );
  }
  if (mode === "rename") {
    return (
      <RenameForm
        initial={path}
        busy={rename.isPending}
        error={rename.error}
        onSubmit={submitRename}
        onCancel={() => onMode("view")}
      />
    );
  }
  if (mode === "delete") {
    return (
      <DeleteConfirm
        busy={remove.isPending}
        error={remove.error}
        onConfirm={() => remove.mutate(path, { onSuccess: onRemoved })}
        onCancel={() => onMode("view")}
      />
    );
  }
  return null;
}

/** The centre column: the note, its editor, and the human's actions. */
export function NoteView({
  scope,
  note,
  onOpen,
  onCreate,
  onRemoved,
}: {
  scope: LibraryScope;
  note: Note;
  onOpen: (path: string) => void;
  onCreate: (target: string) => void;
  onRemoved: () => void;
}) {
  const save = useSaveNote(scope);
  // A note just created is empty: it opens ready to be written.
  const [mode, setMode] = useState<Mode>(note.body === "" ? "edit" : "view");
  const [draft, setDraft] = useState(note.body);
  const startEdit = () => {
    setDraft(note.body);
    setMode("edit");
  };
  return (
    <article className="mx-auto flex min-h-full w-full max-w-[720px] flex-col px-10 pt-11 pb-10">
      <header>
        <h2 className="mb-1.5 text-[32px] leading-tight font-semibold tracking-tight">
          {note.title}
        </h2>
        <Byline note={note} />
      </header>
      <div className="mb-6 flex justify-end">
        <NoteActions
          scope={scope}
          path={note.path}
          mode={mode}
          onMode={setMode}
          onEdit={startEdit}
          onOpen={onOpen}
          onRemoved={onRemoved}
        />
      </div>
      {mode === "edit" ? (
        <NoteEditor
          draft={draft}
          preview={(body) => (
            <NoteMarkdown
              body={body}
              links={note.links}
              onOpen={onOpen}
              onCreate={onCreate}
            />
          )}
          busy={save.isPending}
          error={save.error}
          onChange={setDraft}
          onSave={() =>
            save.mutate(
              { path: note.path, body: draft },
              { onSuccess: () => setMode("view") },
            )
          }
          onCancel={() => setMode("view")}
        />
      ) : (
        <NoteMarkdown
          body={note.body}
          links={note.links}
          onOpen={onOpen}
          onCreate={onCreate}
        />
      )}
    </article>
  );
}
