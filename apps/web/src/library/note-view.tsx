import { type Note, notePathSchema } from "@felis/shared";
import { type FormEvent, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { MentionButton } from "../chat/mentions.tsx";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { NoteHeaderActions } from "./note-actions.tsx";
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
    <p className="t3 text-[12.5px]">
      {note.path.includes("/") && (
        <span>{note.path.slice(0, note.path.lastIndexOf("/"))} · </span>
      )}
      {note.modifiedBy === null ? (
        t("notes.modified", { date })
      ) : (
        <Trans
          t={t}
          i18nKey="notes.modifiedBy"
          values={{ date }}
          components={{ author: <MentionButton handle={note.modifiedBy} /> }}
        />
      )}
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

function useNoteMode(note: Note) {
  // A note just created is empty: it opens ready to be written.
  const [mode, setMode] = useState<Mode>(note.body === "" ? "edit" : "view");
  const [draft, setDraft] = useState(note.body);
  const [openedAt, setOpenedAt] = useState(note.updatedAt);
  const startEdit = () => {
    setDraft(note.body);
    setOpenedAt(note.updatedAt);
    setMode("edit");
  };
  return { mode, setMode, draft, setDraft, openedAt, startEdit };
}

async function submitRename(
  from: string,
  to: string,
  change: ReturnType<typeof useRenameNote>,
  onOpen: (path: string) => void,
): Promise<boolean> {
  try {
    await change.mutateAsync({ from, to });
    onOpen(to);
    return true;
  } catch {
    return false;
  }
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
  const rename = useRenameNote(scope);
  const remove = useRemoveNote(scope);
  const { mode, setMode, draft, setDraft, openedAt, startEdit } =
    useNoteMode(note);
  return (
    <article className="mx-auto flex min-h-full w-full max-w-[720px] flex-col px-4 py-5 md:p-10">
      <header className="mb-5">
        <h2 className="mb-1.5 text-2xl md:text-[34px] wrap-anywhere leading-tight font-semibold tracking-[-0.02em]">
          {note.title}
        </h2>
        <Byline note={note} />
      </header>
      {mode === "rename" ? (
        <div className="mb-6 max-w-md">
          <RenameForm
            initial={note.path}
            busy={rename.isPending}
            error={rename.error}
            onSubmit={(to) => submitRename(note.path, to, rename, onOpen)}
            onCancel={() => setMode("view")}
          />
        </div>
      ) : null}
      {mode === "delete" ? (
        <div className="mb-6 max-w-md">
          <DeleteConfirm
            busy={remove.isPending}
            error={remove.error}
            onConfirm={() => remove.mutate(note.path, { onSuccess: onRemoved })}
            onCancel={() => setMode("view")}
          />
        </div>
      ) : null}
      {mode === "view" ? (
        <NoteHeaderActions
          scope={scope}
          note={note}
          onEdit={startEdit}
          onRename={() => setMode("rename")}
          onDelete={() => setMode("delete")}
          onOpen={onOpen}
          onCreate={onCreate}
        />
      ) : null}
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
              { path: note.path, body: draft, unchangedSince: openedAt },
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
