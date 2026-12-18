import type { Note } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { errorText } from "../settings/errors.ts";
import { NoteAside } from "./note-aside.tsx";
import { MissingNotePrompt } from "./note-create.tsx";
import { NoteShelf } from "./note-shelf.tsx";
import { NoteView } from "./note-view.tsx";
import {
  type LibraryScope,
  useNote,
  useNoteSearch,
  useNotes,
  useSaveNote,
} from "./queries.ts";

type Detail = ReturnType<typeof useNote>;

function Centered({
  children,
  danger = false,
}: {
  children: string;
  danger?: boolean;
}) {
  return (
    <div className="flex flex-1 items-center justify-center p-6 text-center text-sm">
      <p
        role={danger ? "alert" : undefined}
        className={danger ? "text-danger" : "t2"}
      >
        {children}
      </p>
    </div>
  );
}

function EmptyState({ count }: { count: number | undefined }) {
  const { t } = useTranslation(["rooms", "common"]);
  if (count === undefined) {
    return <Centered>{t("common:loading")}</Centered>;
  }
  if (count > 0) {
    return <Centered>{t("notes.pick")}</Centered>;
  }
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
      <h2 className="text-lg font-semibold">{t("notes.emptyTitle")}</h2>
      <p className="t2 max-w-md text-sm">{t("notes.emptyBody")}</p>
    </div>
  );
}

function Centre({
  scope,
  path,
  count,
  notesError,
  detail,
  onOpen,
  onCreate,
  onRemoved,
}: {
  scope: LibraryScope;
  path: string | undefined;
  count: number | undefined;
  notesError: unknown;
  detail: Detail;
  onOpen: (path: string) => void;
  onCreate: (target: string) => void;
  onRemoved: () => void;
}) {
  const { t } = useTranslation(["rooms", "common"]);
  if (path === undefined) {
    return notesError ? (
      <Centered danger>{errorText(notesError)}</Centered>
    ) : (
      <EmptyState count={count} />
    );
  }
  if (detail.isError) {
    return <Centered danger>{errorText(detail.error)}</Centered>;
  }
  if (detail.data === undefined) {
    return <Centered>{t("common:loading")}</Centered>;
  }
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

function SearchField({
  query,
  error,
  onChange,
}: {
  query: string;
  error: unknown;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <div className="relative min-w-0 flex-1">
      <span className="t3 pointer-events-none absolute top-[11px] left-[11px] flex">
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM20 20l-4-4" />
        </svg>
      </span>
      <input
        type="search"
        className="input h-9 pl-[34px]"
        aria-label={t("notes.searchLabel")}
        placeholder={t("notes.searchPlaceholder")}
        value={query}
        onChange={(event) => onChange(event.target.value)}
      />
      {error ? (
        <p role="alert" className="absolute top-10 text-xs text-danger">
          {errorText(error)}
        </p>
      ) : null}
    </div>
  );
}

function AsideSlot({
  scope,
  note,
  onOpen,
  onCreate,
}: {
  scope: LibraryScope;
  note: Note | undefined;
  onOpen: (path: string) => void;
  onCreate: (target: string) => void;
}) {
  if (note === undefined) return null;
  return (
    <NoteAside scope={scope} note={note} onOpen={onOpen} onCreate={onCreate} />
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

function BrowseContent({
  scope,
  note,
  notes,
  detail,
  search,
  browse,
}: {
  scope: LibraryScope;
  note: string | undefined;
  notes: ReturnType<typeof useNotes>;
  detail: Detail;
  search: ReturnType<typeof useNoteSearch>;
  browse: ReturnType<typeof useBrowse>;
}) {
  const { save, query, setQuery, pendingCreate, setPendingCreate, go, create } =
    browse;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <NoteShelf
          notes={notes.data?.notes}
          hits={search.data?.hits}
          searching={query.trim() !== ""}
          currentPath={note}
          createBusy={save.isPending}
          createError={save.error}
          search={
            <SearchField
              query={query}
              error={search.error}
              onChange={setQuery}
            />
          }
          onOpen={go}
          onCreate={create}
        />
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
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
          <Centre
            scope={scope}
            path={note}
            count={notes.data?.notes.length}
            notesError={notes.error}
            detail={detail}
            onOpen={go}
            onCreate={setPendingCreate}
            onRemoved={() => go(undefined)}
          />
        </div>
        <AsideSlot
          scope={scope}
          note={detail.data}
          onOpen={go}
          onCreate={setPendingCreate}
        />
      </div>
    </div>
  );
}

/** The notes browser: tree, search, rendered note, backlinks and link graph. */
export function NotesBrowser({
  scope,
  note,
  onOpen,
}: {
  scope: LibraryScope;
  note: string | undefined;
  onOpen: (path: string | undefined) => void;
}) {
  const notes = useNotes(scope);
  const detail = useNote(scope, note);
  const browse = useBrowse(scope, onOpen);
  const search = useNoteSearch(scope, browse.query);
  return (
    <BrowseContent
      scope={scope}
      note={note}
      notes={notes}
      detail={detail}
      search={search}
      browse={browse}
    />
  );
}
