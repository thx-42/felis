import type { DocumentSummary, FollowUp } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFollowUps } from "../dms/follow-up-queries.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import {
  DeleteDocumentDialog,
  type Doomed,
} from "./delete-document-dialog.tsx";
import { isReading, useDocuments } from "./document-queries.ts";
import type { AskDelete } from "./file-actions.tsx";
import { FileFilterBar } from "./file-filter-bar.tsx";
import {
  type FileFilters,
  filterDocuments,
  hasFilters,
  noFilters,
} from "./file-filters.ts";
import { FileGrid } from "./file-grid.tsx";
import { type FilesLayout, useFilesLayout } from "./file-layout.ts";
import { FileRows } from "./file-rows.tsx";
import { FileSheet } from "./file-sheet.tsx";
import {
  AnswerCard,
  AttentionCards,
  FilesBanner,
  LayoutSwitch,
} from "./files-home-parts.tsx";
import { IngestionControls } from "./ingestion-controls.tsx";
import type { LibraryScope } from "./queries.ts";
import { RemovedNotice } from "./removed-notice.tsx";
import { TrashView } from "./trash-view.tsx";

/** A big library shows its files by groups: thousands of rows are slow. */
const pageSize = 50;
const noQuestions: FollowUp[] = [];

/** The value once it has stopped changing for `delay` milliseconds. */
function useDebounced(value: string, delay: number): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return settled;
}

function ShownFiles({
  scope,
  documents,
  layout,
  query,
  onOpen,
  onDelete,
}: {
  scope: LibraryScope;
  documents: readonly DocumentSummary[];
  layout: FilesLayout;
  query: string;
  onOpen: (path: string) => void;
  onDelete: AskDelete;
}) {
  const { t } = useTranslation("rooms");
  const [count, setCount] = useState(pageSize);
  const visible = documents.slice(0, count);
  const remaining = documents.length - visible.length;
  return (
    <>
      {layout === "list" ? (
        <FileRows
          documents={visible}
          query={query}
          onOpen={onOpen}
          onDelete={onDelete}
        />
      ) : (
        <FileGrid
          scope={scope}
          documents={visible}
          onOpen={onOpen}
          onDelete={onDelete}
        />
      )}
      {remaining > 0 ? (
        <Button
          variant="secondary"
          onClick={() => setCount((before) => before + pageSize)}
        >
          {t("library.files.showMore", { remaining })}
        </Button>
      ) : null}
    </>
  );
}

function FilesHome({
  workspaceId,
  query,
  onQuery,
  filters,
  onFilters,
  onOpen,
  onDelete,
  onTrash,
}: {
  workspaceId: string;
  query: string;
  onQuery: (value: string) => void;
  filters: FileFilters;
  onFilters: (next: FileFilters) => void;
  onOpen: (path: string) => void;
  onDelete: AskDelete;
  onTrash: () => void;
}) {
  const { t } = useTranslation(["rooms", "common"]);
  const scope: LibraryScope = workspaceId;
  const [layout, setLayout] = useFilesLayout();
  const settled = useDebounced(query, 200);
  const documents = useDocuments(scope, settled);
  const all = documents.data?.documents ?? [];
  const shown = filterDocuments(all, filters);
  const searching = settled.trim() !== "";
  const paths = new Set(all.map((doc) => doc.path));
  const questions = (useFollowUps(workspaceId).data ?? noQuestions).filter(
    (one) => one.question !== null && paths.has(one.document.path),
  );
  const reading = all.filter((doc) => isReading(doc.stage));
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <FilesBanner scope={scope} query={query} onQuery={onQuery} />
      <div className="mx-auto flex w-full max-w-[880px] flex-col gap-5 px-3 pb-10 md:px-8">
        <FileFilterBar
          documents={all}
          filters={filters}
          onFilters={onFilters}
        />
        {documents.error ? (
          <p role="alert" className="text-sm text-danger">
            {errorText(documents.error)}
          </p>
        ) : null}
        {searching ? (
          <AnswerCard documents={shown} query={settled} onOpen={onOpen} />
        ) : (
          <AttentionCards
            questions={questions}
            reading={reading}
            onOpen={onOpen}
          />
        )}
        <div className="flex flex-wrap items-center gap-3">
          <span className="eyebrow mr-auto">
            {searching || hasFilters(filters)
              ? t("library.files.results", { count: shown.length })
              : t("library.files.all", { count: shown.length })}
          </span>
          <Button variant="ghost" size="sm" onClick={onTrash}>
            {t("library.files.trash.title")}
          </Button>
          <IngestionControls scope={scope} reading={reading.length > 0} />
          <LayoutSwitch layout={layout} onLayout={setLayout} />
        </div>
        {documents.data === undefined && !documents.error ? (
          <p className="t3 text-sm">{t("common:loading")}</p>
        ) : null}
        {documents.data !== undefined && shown.length === 0 ? (
          <p className="t2 text-sm">
            {searching
              ? t("library.files.noResults", { query: settled.trim() })
              : hasFilters(filters)
                ? t("library.files.filters.empty")
                : t("library.files.empty")}
          </p>
        ) : null}
        <ShownFiles
          key={JSON.stringify([settled, filters])}
          scope={scope}
          documents={shown}
          layout={layout}
          query={settled}
          onOpen={onOpen}
          onDelete={onDelete}
        />
      </div>
    </div>
  );
}

/** The Files tab: search and filters over the files, or one file's sheet. */
export function FilesTab({
  workspaceId,
  file,
}: {
  workspaceId: string;
  file: string | undefined;
}) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<FileFilters>(noFilters);
  const go = (path: string | undefined) => {
    void navigate({
      to: "/w/$workspaceId/library",
      params: { workspaceId },
      search: { tab: "files", ...(path === undefined ? {} : { file: path }) },
    });
  };
  const [doomed, setDoomed] = useState<Doomed | null>(null);
  const [removed, setRemoved] = useState<string | null>(null);
  const [inTrash, setInTrash] = useState(false);
  const dismiss = useCallback(() => setRemoved(null), []);
  const view =
    file !== undefined ? (
      <FileSheet
        workspaceId={workspaceId}
        path={file}
        query={query}
        onBack={() => go(undefined)}
        onDelete={setDoomed}
      />
    ) : inTrash ? (
      <TrashView scope={workspaceId} onBack={() => setInTrash(false)} />
    ) : (
      <FilesHome
        workspaceId={workspaceId}
        query={query}
        onQuery={setQuery}
        filters={filters}
        onFilters={setFilters}
        onOpen={go}
        onDelete={setDoomed}
        onTrash={() => setInTrash(true)}
      />
    );
  return (
    <>
      {view}
      {doomed ? (
        <DeleteDocumentDialog
          scope={workspaceId}
          doc={doomed}
          onClose={() => setDoomed(null)}
          onDeleted={(trashId) => {
            setDoomed(null);
            setRemoved(trashId);
            if (file !== undefined) go(undefined);
          }}
        />
      ) : null}
      {removed ? (
        <RemovedNotice
          key={removed}
          scope={workspaceId}
          trashId={removed}
          onDone={dismiss}
        />
      ) : null}
    </>
  );
}
