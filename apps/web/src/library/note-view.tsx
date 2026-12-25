import { type Note, notePathSchema } from "@felis/shared";
import { type FormEvent, type ReactNode, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { MentionButton } from "../chat/mentions.tsx";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { NoteHeaderActions } from "./note-actions.tsx";
import { NoteEditor } from "./note-editor.tsx";
import { NoteLinks } from "./note-links.tsx";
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
    <p className="m-by">
      {note.path.includes("/") && (
        <span>{note.path.slice(0, note.path.lastIndexOf("/"))}, </span>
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

/** The note's text, without a first heading that only repeats its title. */
function withoutTitle({ body, title }: Note): string {
  const [first = "", ...rest] = body.trimStart().split("\n");
  return first.replace(/^#\s+/, "").trim() === title && first.startsWith("# ")
    ? rest.join("\n")
    : body;
}

function Head({ note, children }: { note: Note; children: ReactNode }) {
  return (
    <header className="m-flx items-start!">
      <div className="m-gr min-w-0">
        <h1 className="wrap-anywhere">{note.title}</h1>
        <Byline note={note} />
      </div>
      {children}
    </header>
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
      <label className="label flex flex-col gap-[5px]">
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
    <section className="m-pan flex flex-col gap-2">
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
  const follow = { onOpen, onCreate };
  return (
    <article className="m-md">
      <Head note={note}>
        {mode === "view" ? (
          <NoteHeaderActions
            onEdit={startEdit}
            onRename={() => setMode("rename")}
            onDelete={() => setMode("delete")}
          />
        ) : null}
      </Head>
      {mode === "rename" ? (
        <RenameForm
          initial={note.path}
          busy={rename.isPending}
          error={rename.error}
          onSubmit={(to) => submitRename(note.path, to, rename, onOpen)}
          onCancel={() => setMode("view")}
        />
      ) : null}
      {mode === "delete" ? (
        <DeleteConfirm
          busy={remove.isPending}
          error={remove.error}
          onConfirm={() => remove.mutate(note.path, { onSuccess: onRemoved })}
          onCancel={() => setMode("view")}
        />
      ) : null}
      {mode === "edit" ? (
        <NoteEditor
          draft={draft}
          preview={(body) => (
            <NoteMarkdown body={body} links={note.links} {...follow} />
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
          body={withoutTitle(note)}
          links={note.links}
          {...follow}
        />
      )}
      {mode === "edit" ? null : (
        <NoteLinks scope={scope} note={note} {...follow} />
      )}
    </article>
  );
}
