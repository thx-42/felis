import type { DocumentSummary } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { documentMeta } from "./file-format.ts";
import { StageChip } from "./file-progress.tsx";
import { Highlight } from "./highlight.tsx";

function FileRow({
  doc,
  query,
  current,
  onOpen,
}: {
  doc: DocumentSummary;
  query: string;
  current: boolean;
  onOpen: (path: string) => void;
}) {
  const { t, i18n } = useTranslation("rooms");
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(doc.path)}
        aria-current={current ? "page" : undefined}
        className={cn(
          "flex w-full items-start gap-3 rounded-sm px-2.5 py-2.5 text-left hover:bg-hover",
          current && "bg-hover",
        )}
      >
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-sm font-medium">{doc.name}</span>
          <span className="t3 text-xs">{documentMeta(doc, i18n.language)}</span>
          {doc.hit ? (
            <span className="t2 text-xs leading-[1.45]">
              {t("library.files.foundIn", {
                where: t(`library.files.places.${doc.hit.where}`),
              })}{" "}
              <Highlight text={doc.hit.snippet} query={query} />
            </span>
          ) : null}
        </span>
        <span className="pt-0.5">
          <StageChip stage={doc.stage} position={doc.position} />
        </span>
      </button>
    </li>
  );
}

export function SearchField({
  query,
  onQuery,
}: {
  query: string;
  onQuery: (value: string) => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <label className="flex h-[38px] items-center gap-2 rounded-sm border border-line-2 bg-surface px-2.5">
      <span className="t3 flex">
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM20 20l-4-4" />
        </svg>
      </span>
      <input
        type="search"
        value={query}
        aria-label={t("library.files.searchLabel")}
        placeholder={t("library.files.searchPlaceholder")}
        onChange={(event) => onQuery(event.target.value)}
        className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-3"
      />
    </label>
  );
}

/** The left column: the files and their search results. */
export function FileList({
  documents,
  error,
  searching,
  query,
  activePath,
  onQuery,
  onOpen,
}: {
  documents: readonly DocumentSummary[] | undefined;
  error: unknown;
  searching: boolean;
  query: string;
  activePath: string | undefined;
  onQuery: (value: string) => void;
  onOpen: (path: string) => void;
}) {
  const { t } = useTranslation(["rooms", "common"]);
  return (
    <div className="flex min-h-0 flex-col gap-2.5 border-b border-line p-3 md:border-r md:border-b-0">
      <SearchField query={query} onQuery={onQuery} />
      {error ? (
        <p role="alert" className="px-1 text-xs text-danger">
          {errorText(error)}
        </p>
      ) : null}
      {documents === undefined && !error ? (
        <p className="t3 px-1 text-xs">{t("common:loading")}</p>
      ) : null}
      {documents !== undefined && documents.length === 0 && searching ? (
        <p className="t3 px-1 text-xs">
          {t("library.files.noResults", { query: query.trim() })}
        </p>
      ) : null}
      <ul className="flex flex-col gap-0.5">
        {documents?.map((doc) => (
          <FileRow
            key={doc.path}
            doc={doc}
            query={query}
            current={doc.path === activePath}
            onOpen={onOpen}
          />
        ))}
      </ul>
    </div>
  );
}
