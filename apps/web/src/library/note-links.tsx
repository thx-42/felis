import type { Note } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { RowButton } from "../kit/row.tsx";
import { LinkGraph } from "./link-graph.tsx";
import { type LibraryScope, useNoteGraph } from "./queries.ts";

function workspaceOf(scope: LibraryScope) {
  if (typeof scope === "string") return scope;
  return scope.kind === "workspace" ? scope.id : undefined;
}

/** Under a note: who cites it, then the map of what it is linked to. */
export function NoteLinks({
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
  const { t } = useTranslation("rooms");
  const graph = useNoteGraph(scope, note.path).data;
  return (
    <>
      {note.backlinks.length ? (
        <section className="m-pan">
          <h3>{t("notes.backlinks")}</h3>
          {note.backlinks.map((backlink) => (
            <RowButton
              key={backlink.path}
              title={backlink.title}
              onClick={() => onOpen(backlink.path)}
            />
          ))}
        </section>
      ) : null}
      {graph && graph.nodes.length > 1 ? (
        <section className="m-pan">
          <h3>{t("notes.graph")}</h3>
          <LinkGraph
            graph={graph}
            currentPath={note.path}
            workspaceId={workspaceOf(scope)}
            onOpen={onOpen}
            onCreate={onCreate}
          />
        </section>
      ) : null}
    </>
  );
}
