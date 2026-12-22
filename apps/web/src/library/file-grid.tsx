import type { DocumentSummary } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { documentFileUrl } from "./document-queries.ts";
import { type AskDelete, FileActions } from "./file-actions.tsx";
import { titleOf } from "./file-filters.ts";
import { StageChip } from "./file-progress.tsx";
import { fileLine } from "./file-rows.tsx";
import type { LibraryScope } from "./queries.ts";

function fileExtension(doc: DocumentSummary): string {
  const dot = doc.name.lastIndexOf(".");
  const fromName =
    dot > 0 && dot < doc.name.length - 1
      ? doc.name.slice(dot + 1)
      : (doc.mediaType.split("/")[1] ?? "");
  const cleaned = fromName
    .replace(/[+;].*$/, "")
    .toUpperCase()
    .slice(0, 5);
  return cleaned === "" ? "—" : cleaned;
}

function Vignette({
  scope,
  doc,
}: {
  scope: LibraryScope;
  doc: DocumentSummary;
}) {
  if (doc.mediaType.startsWith("image/")) {
    return (
      <div className="h-[120px] flex-none overflow-hidden bg-panel">
        <img
          loading="lazy"
          src={documentFileUrl(scope, doc.path)}
          alt={titleOf(doc)}
          className="h-[120px] w-full object-cover"
        />
      </div>
    );
  }
  return (
    <div className="flex h-[120px] flex-none items-center justify-center bg-panel p-4">
      <div className="flex h-full w-[86px] items-center justify-center rounded-sm border border-line bg-surface shadow-soft">
        <span className="text-base font-semibold tracking-wide text-ink-2">
          {fileExtension(doc)}
        </span>
      </div>
    </div>
  );
}

/** The Grid layout: cards with a small thumbnail, opening the file's sheet. */
export function FileGrid({
  scope,
  documents,
  onOpen,
  onDelete,
}: {
  scope: LibraryScope;
  documents: readonly DocumentSummary[];
  onOpen: (path: string) => void;
  onDelete: AskDelete;
}) {
  const { i18n } = useTranslation("rooms");
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3">
      {documents.map((doc) => (
        <FileActions
          key={doc.path}
          doc={doc}
          onDelete={onDelete}
          menuClass="pop absolute top-1.5 right-1.5 grid size-8 place-items-center text-ink-2 hover:text-ink"
        >
          <button
            type="button"
            onClick={() => onOpen(doc.path)}
            className="card flex w-full min-w-0 flex-col overflow-hidden text-left transition-colors hover:bg-hover"
          >
            <Vignette scope={scope} doc={doc} />
            <span className="flex min-w-0 flex-col gap-1 p-2.5">
              <span className="truncate text-sm font-medium">
                {titleOf(doc)}
              </span>
              <span className="t3 truncate text-xs">
                {fileLine(doc, i18n.language)}
              </span>
              <StageChip
                stage={doc.stage}
                position={doc.position}
                waiting={doc.status === "waiting"}
              />
            </span>
          </button>
        </FileActions>
      ))}
    </div>
  );
}
