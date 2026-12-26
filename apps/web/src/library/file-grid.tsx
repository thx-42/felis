import type { DocumentSummary } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Dither } from "../kit/bits.tsx";
import { hueFor } from "../kit/hash-hue.ts";
import { skin } from "../kit/hue.ts";
import { documentFileUrl } from "./document-queries.ts";
import { type AskDelete, FileActions } from "./file-actions.tsx";
import { titleOf } from "./file-filters.ts";
import { documentDate } from "./file-format.ts";
import { StageMark } from "./file-progress.tsx";
import { fileLine } from "./file-rows.tsx";
import { Paper } from "./paper.tsx";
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
      <span className="m-pv">
        <img
          loading="lazy"
          src={documentFileUrl(scope, doc.path)}
          alt={titleOf(doc)}
          className="size-full object-cover"
        />
      </span>
    );
  }
  return (
    <span className="m-pv" style={skin({ h: hueFor(doc.type ?? "") })}>
      <Dither />
      <Paper type={doc.type} />
      <span className="m-ext">{fileExtension(doc)}</span>
    </span>
  );
}

/** The files as cards with a small picture. */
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
    <div className="m-gridf">
      {documents.map((doc) => (
        <FileActions key={doc.path} doc={doc} onDelete={onDelete}>
          <button type="button" onClick={() => onOpen(doc.path)}>
            <Vignette scope={scope} doc={doc} />
            <span className="m-tt">
              {titleOf(doc)}
              <small>
                {[doc.type, documentDate(doc.date, i18n.language)]
                  .filter(Boolean)
                  .join(", ") || fileLine(doc)}
              </small>
              <StageMark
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
