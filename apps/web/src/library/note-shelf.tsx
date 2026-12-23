import type { LibrarySearchHit, NoteSummary } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { AddButton } from "../kit/add-button.tsx";
import { Pill } from "../kit/bits.tsx";
import { SearchField } from "../kit/controls.tsx";
import { Icon } from "../kit/icon.tsx";
import { RowButton } from "../kit/row.tsx";
import { errorText } from "../settings/errors.ts";
import { NewNoteDialog } from "./new-note-dialog.tsx";
import { noteFolders } from "./note-path.ts";

/** Notes under the folder they are kept in; those kept in none come first. */
function byFolder(notes: readonly NoteSummary[], language: string) {
  const order = new Intl.Collator(language, { numeric: true });
  const folders = new Map<string, NoteSummary[]>();
  for (const note of notes) {
    const folder = note.path.split("/").slice(0, -1).join("/");
    folders.set(folder, [...(folders.get(folder) ?? []), note]);
  }
  return [...folders]
    .sort(([a], [b]) => order.compare(a, b))
    .map(([folder, rows]) => ({
      folder,
      rows: rows.toSorted((a, b) => order.compare(a.title, b.title)),
    }));
}

function Folders({
  notes,
  onOpen,
}: {
  notes: readonly NoteSummary[];
  onOpen: (path: string) => void;
}) {
  const { t, i18n } = useTranslation("rooms");
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "long" });
  return byFolder(notes, i18n.language).map(({ folder, rows }) => (
    <section key={folder}>
      {folder ? (
        <h2 className="m-cat">
          <span className="inline-block first-letter:uppercase">{folder}</span>
        </h2>
      ) : null}
      <div className="m-rooms">
        {rows.map((note) => (
          <RowButton
            key={note.path}
            strong
            chevron={false}
            lead={<Icon name="note" />}
            title={note.title}
            text={t("notes.modified", {
              date: date.format(new Date(note.updatedAt)),
            })}
            aside={
              (note.linkCount ?? 0) > 0 ? (
                <Pill>
                  {t("notes.linkCount", { count: note.linkCount ?? 0 })}
                </Pill>
              ) : undefined
            }
            onClick={() => onOpen(note.path)}
          />
        ))}
      </div>
    </section>
  ));
}

function Hits({
  hits,
  onOpen,
}: {
  hits: readonly LibrarySearchHit[] | undefined;
  onOpen: (path: string) => void;
}) {
  const { t } = useTranslation(["rooms", "common"]);
  if (!hits?.length)
    return (
      <p className="m-emp">
        {hits ? t("notes.searchEmpty") : t("common:loading")}
      </p>
    );
  return (
    <div className="m-rooms">
      {hits.map((hit) => (
        <RowButton
          key={hit.path}
          strong
          chevron={false}
          lead={<Icon name="note" />}
          title={hit.title}
          text={hit.snippet}
          onClick={() => onOpen(hit.path)}
        />
      ))}
    </div>
  );
}

function NoNotes({ loading }: { loading: boolean }) {
  const { t } = useTranslation(["rooms", "common"]);
  return loading ? (
    <p className="m-emp">{t("common:loading")}</p>
  ) : (
    <div className="m-emp">
      <h2>{t("notes.emptyTitle")}</h2>
      <p>{t("notes.emptyBody")}</p>
    </div>
  );
}

/** Every note, folder by folder, or what a search finds in their text. */
export function NoteShelf(props: {
  notes: readonly NoteSummary[] | undefined;
  error: unknown;
  hits: readonly LibrarySearchHit[] | undefined;
  query: string;
  createBusy: boolean;
  createError: unknown;
  onSearch: (query: string) => void;
  onOpen: (path: string) => void;
  onCreate: (path: string) => Promise<boolean>;
}) {
  const { notes, error, query, onOpen, onCreate } = props;
  const { t } = useTranslation("rooms");
  const [creating, setCreating] = useState(false);
  const create = async (path: string) => {
    if (await onCreate(path)) setCreating(false);
  };
  return (
    <>
      <div className="m-flx">
        <div className="m-gr">
          <SearchField
            placeholder={t("notes.searchPlaceholder")}
            value={query}
            onChange={props.onSearch}
          />
        </div>
        <AddButton label={t("notes.new")} onClick={() => setCreating(true)} />
      </div>
      {error ? (
        <p role="alert" className="text-danger">
          {errorText(error)}
        </p>
      ) : query.trim() ? (
        <Hits hits={props.hits} onOpen={onOpen} />
      ) : notes?.length ? (
        <Folders notes={notes} onOpen={onOpen} />
      ) : (
        <NoNotes loading={notes === undefined} />
      )}
      {creating ? (
        <NewNoteDialog
          folders={noteFolders((notes ?? []).map((entry) => entry.path))}
          busy={props.createBusy}
          error={props.createError}
          onCreate={(path) => void create(path)}
          onClose={() => setCreating(false)}
        />
      ) : null}
    </>
  );
}
