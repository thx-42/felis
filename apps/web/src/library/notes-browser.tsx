import { useState } from "react";
import { useTranslation } from "react-i18next";
import { BackButton } from "../kit/back.tsx";
import { useDesktop } from "../kit/device.ts";
import { errorText } from "../settings/errors.ts";
import { MissingNotePrompt } from "./note-create.tsx";
import { NoteShelf } from "./note-shelf.tsx";
import { NoteTree } from "./note-tree-nav.tsx";
import { NoteView } from "./note-view.tsx";
import { NotesMap } from "./notes-map.tsx";
import { NotesToolbar, type NotesView } from "./notes-toolbar.tsx";
import { NotesTrash } from "./notes-trash.tsx";
import {
  type LibraryScope,
  useNote,
  useNoteSearch,
  useNotes,
  useSaveNote,
} from "./queries.ts";

type Detail = ReturnType<typeof useNote>;

/** The open note, once read. */
function OpenNote({
  scope,
  detail,
  onOpen,
  onCreate,
  onRemoved,
}: {
  scope: LibraryScope;
  detail: Detail;
  onOpen: (path: string) => void;
  onCreate: (target: string) => void;
  onRemoved: () => void;
}) {
  const { t } = useTranslation("common");
  if (detail.isError)
    return (
      <p role="alert" className="text-danger">
        {errorText(detail.error)}
      </p>
    );
  if (detail.data === undefined) return <p className="m-emp">{t("loading")}</p>;
  return (
    <NoteView
      key={detail.data.path}
      scope={scope}
      note={detail.data}
      onOpen={onOpen}
      onCreate={onCreate}
      onRemoved={onRemoved}
    />
  );
}

function CreateBanner({
  target,
  busy,
  error,
  onCreate,
  onCancel,
}: {
  target: string | null;
  busy: boolean;
  error: unknown;
  onCreate: (target: string) => void;
  onCancel: () => void;
}) {
  if (target === null) return null;
  return (
    <MissingNotePrompt
      target={target}
      busy={busy}
      error={error}
      onConfirm={() => onCreate(target)}
      onCancel={onCancel}
    />
  );
}

function useBrowse(
  scope: LibraryScope,
  onOpen: (path: string | undefined) => void,
) {
  const save = useSaveNote(scope);
  const [query, setQuery] = useState("");
  const [pendingCreate, setPendingCreate] = useState<string | null>(null);
  const go = (target: string | undefined) => {
    setQuery("");
    setPendingCreate(null);
    save.reset();
    onOpen(target);
  };
  const create = async (path: string): Promise<boolean> => {
    save.reset();
    try {
      await save.mutateAsync({ path, body: "", create: true });
      go(path);
      return true;
    } catch {
      return false;
    }
  };
  return { save, query, setQuery, pendingCreate, setPendingCreate, go, create };
}

/** Every note by folder, then the one opened, beside the others where there is room. */
export function NotesBrowser({
  scope,
  note,
  onOpen,
}: {
  scope: LibraryScope;
  note: string | undefined;
  onOpen: (path: string | undefined) => void;
}) {
  const { t } = useTranslation("rooms");
  const desktop = useDesktop();
  const [view, setView] = useState<NotesView>("list");
  const [trash, setTrash] = useState(false);
  const notes = useNotes(scope);
  const detail = useNote(scope, note);
  const browse = useBrowse(scope, onOpen);
  const { save, query, setQuery, pendingCreate, setPendingCreate, go, create } =
    browse;
  const search = useNoteSearch(scope, query);
  if (note === undefined) {
    if (trash)
      return <NotesTrash scope={scope} onBack={() => setTrash(false)} />;
    return (
      <>
        <NotesToolbar
          view={view}
          onView={setView}
          onTrash={() => setTrash(true)}
        />
        {view === "map" ? (
          <NotesMap scope={scope} onOpen={go} />
        ) : (
          <NoteShelf
            notes={notes.data?.notes}
            error={notes.error ?? search.error}
            hits={search.data?.hits}
            query={query}
            createBusy={save.isPending}
            createError={save.error}
            onSearch={setQuery}
            onOpen={go}
            onCreate={create}
          />
        )}
      </>
    );
  }
  const open = (
    <div className="min-w-0">
      <CreateBanner
        target={pendingCreate}
        busy={save.isPending}
        error={save.error}
        onCreate={(target) => {
          void create(target);
        }}
        onCancel={() => {
          save.reset();
          setPendingCreate(null);
        }}
      />
      <OpenNote
        scope={scope}
        detail={detail}
        onOpen={go}
        onCreate={setPendingCreate}
        onRemoved={() => go(undefined)}
      />
    </div>
  );
  return (
    <>
      <BackButton onClick={() => go(undefined)}>
        {t("library.tabs.notes")}
      </BackButton>
      {desktop ? (
        <div className="m-split m-nts">
          <NoteTree notes={notes.data?.notes} currentPath={note} onOpen={go} />
          {open}
        </div>
      ) : (
        open
      )}
    </>
  );
}
