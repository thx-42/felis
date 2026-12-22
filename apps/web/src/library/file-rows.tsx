import type { DocumentSummary } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { type AskDelete, FileActions } from "./file-actions.tsx";
import { titleOf } from "./file-filters.ts";
import { documentDate } from "./file-format.ts";
import { StageChip } from "./file-progress.tsx";
import { Highlight } from "./highlight.tsx";

/** What a row says under the title: type, who it concerns, its date. */
export function fileLine(doc: DocumentSummary, language: string): string {
  return [doc.type, doc.people[0]?.name, documentDate(doc.date, language)]
    .filter(Boolean)
    .join(" · ");
}

function Thumb() {
  return (
    <span
      aria-hidden="true"
      className="h-10 w-8 flex-none rounded-[4px] bg-[repeating-linear-gradient(180deg,#e9e9ec_0_5px,#c9c9cf_5px_6px)] opacity-90"
    />
  );
}

/** The List layout: a readable title per file, what it is, where it is. */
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
  const { t, i18n } = useTranslation("rooms");
  return (
    <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
      {documents.map((doc) => (
        <li key={doc.path}>
          <FileActions
            doc={doc}
            onDelete={onDelete}
            menuClass="grid size-[var(--touch)] flex-none place-items-center rounded-sm text-ink-3 hover:bg-hover hover:text-ink md:size-8"
          >
            <button
              type="button"
              onClick={() => onOpen(doc.path)}
              className="row min-h-[60px] min-w-0 flex-1 gap-3 px-2 py-2 text-left"
            >
              <Thumb />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate text-[15px] font-medium">
                  {titleOf(doc)}
                </span>
                <span className="t2 truncate text-[13px]">
                  {doc.hit && doc.hit.where !== "name" ? (
                    <Highlight text={doc.hit.snippet} query={query} />
                  ) : (
                    fileLine(doc, i18n.language)
                  )}
                </span>
              </span>
              {doc.noteCount > 0 ? (
                <span
                  className="t3 num flex-none text-xs max-sm:hidden"
                  title={t("library.files.comments.count", {
                    count: doc.noteCount,
                  })}
                >
                  {t("library.files.comments.count", { count: doc.noteCount })}
                </span>
              ) : null}
              <StageChip
                stage={doc.stage}
                position={doc.position}
                waiting={doc.status === "waiting"}
              />
            </button>
          </FileActions>
        </li>
      ))}
    </ul>
  );
}
