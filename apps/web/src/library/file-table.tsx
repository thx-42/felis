import type { DocumentSummary } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { documentDate } from "./file-format.ts";
import { StageChip } from "./file-progress.tsx";

function FileTableRow({
  doc,
  onOpen,
}: {
  doc: DocumentSummary;
  onOpen: (path: string) => void;
}) {
  const { i18n } = useTranslation("rooms");
  return (
    <tr
      onClick={() => onOpen(doc.path)}
      className="cursor-pointer border-t border-line hover:bg-hover"
    >
      <td className="max-w-0 px-3 py-2.5">
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onOpen(doc.path);
          }}
          className="block max-w-full truncate text-left text-sm font-medium"
        >
          {doc.name}
        </button>
      </td>
      <td className="hidden px-3 py-2.5 md:table-cell">
        <span className="t3 text-xs">{doc.type ?? "—"}</span>
      </td>
      <td className="hidden px-3 py-2.5 md:table-cell">
        <span className="t3 text-xs">
          {documentDate(doc.date, i18n.language)}
        </span>
      </td>
      <td className="hidden px-3 py-2.5 lg:table-cell">
        <span className="t3 text-xs">{doc.classifiedBy ?? "—"}</span>
      </td>
      <td className="px-3 py-2.5">
        <StageChip stage={doc.stage} position={doc.position} />
      </td>
    </tr>
  );
}

/** The List layout: one row per file, full width, opened in Columns. */
export function FileTable({
  documents,
  onOpen,
}: {
  documents: readonly DocumentSummary[];
  onOpen: (path: string) => void;
}) {
  const { t } = useTranslation("rooms");
  const head = "px-3 py-2 text-xs font-semibold text-ink-3";
  return (
    <div className="overflow-x-auto rounded-md border border-line bg-surface">
      <table className="w-full border-collapse text-left text-sm">
        <thead>
          <tr>
            <th scope="col" className={head}>
              {t("library.files.table.name")}
            </th>
            <th scope="col" className={`${head} hidden md:table-cell`}>
              {t("library.files.table.type")}
            </th>
            <th scope="col" className={`${head} hidden md:table-cell`}>
              {t("library.files.table.date")}
            </th>
            <th scope="col" className={`${head} hidden lg:table-cell`}>
              {t("library.files.table.classifiedBy")}
            </th>
            <th scope="col" className={head}>
              {t("library.files.table.stage")}
            </th>
          </tr>
        </thead>
        <tbody>
          {documents.map((doc) => (
            <FileTableRow key={doc.path} doc={doc} onOpen={onOpen} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
