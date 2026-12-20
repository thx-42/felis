import { useNavigate } from "@tanstack/react-router";
import { type ChangeEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import {
  useAddDocuments,
  useDocument,
  useDocuments,
} from "./document-queries.ts";
import { FileGrid } from "./file-grid.tsx";
import { FileInfo } from "./file-info.tsx";
import {
  type FilesLayout,
  filesLayouts,
  useFilesLayout,
} from "./file-layout.ts";
import { FileList, SearchField } from "./file-list.tsx";
import { FilePreview } from "./file-preview.tsx";
import { FileTable } from "./file-table.tsx";
import type { LibraryScope } from "./queries.ts";

const layoutKeys = {
  columns: "library.files.layout.columns",
  list: "library.files.layout.list",
  grid: "library.files.layout.grid",
} as const;

function AddFilesButton({ scope }: { scope: LibraryScope }) {
  const { t } = useTranslation("rooms");
  const input = useRef<HTMLInputElement>(null);
  const add = useAddDocuments(scope);
  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length > 0) add.mutate(files);
  };
  return (
    <div className="flex items-center gap-2">
      <input
        ref={input}
        type="file"
        multiple
        className="hidden"
        aria-label={t("library.files.add")}
        onChange={pick}
      />
      <Button
        variant="secondary"
        disabled={add.isPending}
        onClick={() => input.current?.click()}
      >
        {add.isPending ? t("library.files.adding") : t("library.files.add")}
      </Button>
      {add.isError ? (
        <p role="alert" className="text-xs text-danger">
          {errorText(add.error)}
        </p>
      ) : null}
    </div>
  );
}

function LayoutIcon({ layout }: { layout: FilesLayout }) {
  return (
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
      {layout === "columns" ? (
        <>
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M9 4v16M15 4v16" />
        </>
      ) : layout === "list" ? (
        <>
          <path d="M8 6h13M8 12h13M8 18h13" />
          <path d="M3.5 6h.01M3.5 12h.01M3.5 18h.01" />
        </>
      ) : (
        <>
          <rect x="3" y="3" width="7" height="7" rx="1" />
          <rect x="14" y="3" width="7" height="7" rx="1" />
          <rect x="3" y="14" width="7" height="7" rx="1" />
          <rect x="14" y="14" width="7" height="7" rx="1" />
        </>
      )}
    </svg>
  );
}

function LayoutSwitch({
  layout,
  onLayout,
}: {
  layout: FilesLayout;
  onLayout: (next: FilesLayout) => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <fieldset aria-label={t("library.files.layout.label")} className="seg m-0">
      {filesLayouts.map((entry) => (
        <button
          key={entry}
          type="button"
          aria-pressed={entry === layout}
          aria-label={t(layoutKeys[entry])}
          title={t(layoutKeys[entry])}
          onClick={() => onLayout(entry)}
          className={cn(entry === layout && "on")}
        >
          <LayoutIcon layout={entry} />
          <span className="max-sm:hidden">{t(layoutKeys[entry])}</span>
        </button>
      ))}
    </fieldset>
  );
}

function FilesToolbar({
  scope,
  layout,
  onLayout,
}: {
  scope: LibraryScope;
  layout: FilesLayout;
  onLayout: (next: FilesLayout) => void;
}) {
  return (
    <div className="flex flex-none items-center justify-between gap-2 border-b border-line px-4 py-2 md:px-5">
      <LayoutSwitch layout={layout} onLayout={onLayout} />
      <AddFilesButton scope={scope} />
    </div>
  );
}

function EmptyFiles() {
  const { t } = useTranslation("rooms");
  return (
    <div className="flex flex-1 items-center justify-center p-8 text-center">
      <p className="t2 max-w-md text-sm">{t("library.files.empty")}</p>
    </div>
  );
}

type DocumentsQuery = ReturnType<typeof useDocuments>;
type DetailQuery = ReturnType<typeof useDocument>;

function DetailPlaceholder({
  detail,
  activePath,
}: {
  detail: DetailQuery;
  activePath: string | undefined;
}) {
  const { t } = useTranslation("common");
  return (
    <div className="flex min-h-[240px] min-w-0 items-center justify-center p-8 text-center md:col-span-2">
      <p
        role={detail.isError ? "alert" : undefined}
        className={detail.isError ? "text-sm text-danger" : "t2 text-sm"}
      >
        {detail.isError
          ? errorText(detail.error)
          : activePath
            ? t("loading")
            : null}
      </p>
    </div>
  );
}

function ColumnsView({
  scope,
  query,
  onQuery,
  documents,
  activePath,
  detail,
  onOpen,
}: {
  scope: LibraryScope;
  query: string;
  onQuery: (value: string) => void;
  documents: DocumentsQuery;
  activePath: string | undefined;
  detail: DetailQuery;
  onOpen: (path: string) => void;
}) {
  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto md:grid-cols-[320px_minmax(0,1fr)_400px] md:overflow-hidden">
      <div className="flex min-h-0 flex-col md:overflow-y-auto">
        <FileList
          documents={documents.data?.documents}
          error={documents.error}
          searching={query.trim() !== ""}
          query={query}
          activePath={activePath}
          onQuery={onQuery}
          onOpen={onOpen}
        />
      </div>
      {detail.data ? (
        <>
          <div className="min-h-0 md:overflow-y-auto">
            <FilePreview scope={scope} doc={detail.data} query={query} />
          </div>
          <div className="min-h-0 md:overflow-y-auto">
            <FileInfo
              key={detail.data.path}
              scope={scope}
              doc={detail.data}
              query={query}
            />
          </div>
        </>
      ) : (
        <DetailPlaceholder detail={detail} activePath={activePath} />
      )}
    </div>
  );
}

function OtherLayout({
  layout,
  scope,
  query,
  onQuery,
  documents,
  onOpen,
}: {
  layout: Exclude<FilesLayout, "columns">;
  scope: LibraryScope;
  query: string;
  onQuery: (value: string) => void;
  documents: DocumentsQuery;
  onOpen: (path: string) => void;
}) {
  const { t } = useTranslation(["rooms", "common"]);
  const shown = documents.data?.documents ?? [];
  const searching = query.trim() !== "";
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3 md:p-5">
      <div className="w-full max-w-sm">
        <SearchField query={query} onQuery={onQuery} />
      </div>
      {documents.error ? (
        <p role="alert" className="px-1 text-xs text-danger">
          {errorText(documents.error)}
        </p>
      ) : null}
      {documents.data === undefined && !documents.error ? (
        <p className="t3 px-1 text-xs">{t("common:loading")}</p>
      ) : null}
      {documents.data !== undefined && shown.length === 0 && searching ? (
        <p className="t3 px-1 text-xs">
          {t("library.files.noResults", { query: query.trim() })}
        </p>
      ) : null}
      {documents.data === undefined ? null : layout === "list" ? (
        <FileTable documents={shown} onOpen={onOpen} />
      ) : (
        <FileGrid scope={scope} documents={shown} onOpen={onOpen} />
      )}
    </div>
  );
}

/** The Files tab: list and search, preview, then summary, notes and read text. */
export function FilesTab({
  workspaceId,
  file,
}: {
  workspaceId: string;
  file: string | undefined;
}) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [layout, setLayout] = useFilesLayout();
  const scope: LibraryScope = workspaceId;
  const documents = useDocuments(scope, query);
  const shown = documents.data?.documents ?? [];
  const searching = query.trim() !== "";
  const selected =
    file !== undefined ? shown.find((doc) => doc.path === file) : undefined;
  const activePath =
    selected?.path ??
    shown[0]?.path ??
    (documents.data === undefined ? file : undefined);
  const detail = useDocument(scope, activePath);
  const empty =
    documents.data !== undefined && !searching && shown.length === 0;
  const open = (path: string) => {
    void navigate({
      to: "/w/$workspaceId/library",
      params: { workspaceId },
      search: { tab: "files", file: path },
    });
  };
  const openInColumns = (path: string) => {
    setLayout("columns");
    open(path);
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <FilesToolbar scope={scope} layout={layout} onLayout={setLayout} />
      {empty ? (
        <EmptyFiles />
      ) : layout === "columns" ? (
        <ColumnsView
          scope={scope}
          query={query}
          onQuery={setQuery}
          documents={documents}
          activePath={activePath}
          detail={detail}
          onOpen={open}
        />
      ) : (
        <OtherLayout
          layout={layout}
          scope={scope}
          query={query}
          onQuery={setQuery}
          documents={documents}
          onOpen={openInColumns}
        />
      )}
    </div>
  );
}
