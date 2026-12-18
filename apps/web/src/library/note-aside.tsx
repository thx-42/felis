import type { Note } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { errorText } from "../settings/errors.ts";
import { LinkGraph } from "./link-graph.tsx";
import { type LibraryScope, useNoteGraph } from "./queries.ts";

/** The right column: backlinks, then the note's place in the link graph. */
export function NoteAside({
  scope,
  note,
  onOpen,
  onCreate,
}: {
  scope: LibraryScope;
  note: Note;
  onOpen: (path: string) => void;
  onCreate: (target: string) => void;
}) {
  const { t } = useTranslation(["rooms", "common"]);
  const graph = useNoteGraph(scope, note.path);
  return (
    <aside className="hidden w-[296px] flex-none flex-col gap-[22px] overflow-y-auto border-l border-line px-4 py-[22px] lg:flex">
      <section>
        <h2 className="eyebrow px-2.5 pb-2">{t("notes.backlinks")}</h2>
        {note.backlinks.length === 0 ? (
          <p className="t3 px-2.5 text-xs">{t("notes.noBacklinks")}</p>
        ) : (
          <ul className="flex flex-col gap-px text-sm">
            {note.backlinks.map((backlink) => (
              <li key={backlink.path}>
                <button
                  type="button"
                  className="row w-full px-2.5 py-2 text-left text-[13.5px] font-medium"
                  onClick={() => onOpen(backlink.path)}
                >
                  {backlink.title}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <h2 className="eyebrow px-2.5 pb-2">{t("notes.graph")}</h2>
        {graph.data === undefined ? (
          <p className="t3 px-2.5 text-xs">
            {graph.isError ? errorText(graph.error) : t("common:loading")}
          </p>
        ) : (
          <LinkGraph
            graph={graph.data}
            currentPath={note.path}
            onOpen={onOpen}
            onCreate={onCreate}
          />
        )}
      </section>
    </aside>
  );
}
