import type { DocumentSummary } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Pill } from "../kit/bits.tsx";
import { type AskDelete, FileActions } from "./file-actions.tsx";
import { titleOf } from "./file-filters.ts";
import { documentDate } from "./file-format.ts";
import { StageMark } from "./file-progress.tsx";
import { Highlight } from "./highlight.tsx";
import { Paper } from "./paper.tsx";

/** What a file is and who it concerns. */
export const fileLine = (doc: DocumentSummary) =>
  [doc.type, doc.people[0]?.name].filter(Boolean).join(", ");

function FileRow({
  doc,
  query,
  onOpen,
}: {
  doc: DocumentSummary;
  query: string;
  onOpen: (path: string) => void;
}) {
  const { t, i18n } = useTranslation("rooms");
  return (
    <button type="button" className="m-row" onClick={() => onOpen(doc.path)}>
      <Paper type={doc.type} />
      <span className="m-tx">
        <b>
          {titleOf(doc)}
          <span>{documentDate(doc.date, i18n.language)}</span>
        </b>
        <p>
          {doc.hit && doc.hit.where !== "name" ? (
            <Highlight text={doc.hit.snippet} query={query} />
          ) : (
            fileLine(doc)
          )}
        </p>
      </span>
      {doc.noteCount > 0 ? (
        <Pill>
          {t("library.files.comments.count", { count: doc.noteCount })}
        </Pill>
      ) : null}
      <StageMark
        stage={doc.stage}
        position={doc.position}
        waiting={doc.status === "waiting"}
      />
    </button>
  );
}

/** The files one under the other: what each is, whose, and when. */
export function FileRows({
  documents,
  query,
  onOpen,
  onDelete,
}: {
  documents: readonly DocumentSummary[];
  query: string;
  onOpen: (path: string) => void;
  onDelete: AskDelete;
}) {
  return (
    <ul className="m-lst m-0 list-none p-0">
      {documents.map((doc) => (
        <li key={doc.path}>
          <FileActions doc={doc} onDelete={onDelete}>
            <FileRow doc={doc} query={query} onOpen={onOpen} />
          </FileActions>
        </li>
      ))}
    </ul>
  );
}
