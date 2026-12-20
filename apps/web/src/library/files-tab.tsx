import type { FollowUp } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useFollowUps } from "../dms/follow-up-queries.ts";
import { errorText } from "../settings/errors.ts";
import { useDocuments } from "./document-queries.ts";
import { FileFilterBar } from "./file-filter-bar.tsx";
import {
  type FileFilters,
  filterDocuments,
  hasFilters,
  noFilters,
} from "./file-filters.ts";
import { FileGrid } from "./file-grid.tsx";
import { useFilesLayout } from "./file-layout.ts";
import { FileRows } from "./file-rows.tsx";
import { FileSheet } from "./file-sheet.tsx";
import {
  AnswerCard,
  AttentionCards,
  FilesBanner,
  LayoutSwitch,
} from "./files-home-parts.tsx";
import { KnowledgePanel } from "./knowledge-panel.tsx";
import type { LibraryScope } from "./queries.ts";

const readingStages = new Set(["queued", "text", "analysis"]);
const noQuestions: FollowUp[] = [];

function FilesHome({
  workspaceId,
  query,
  onQuery,
  filters,
  onFilters,
  onOpen,
}: {
  workspaceId: string;
  query: string;
  onQuery: (value: string) => void;
  filters: FileFilters;
  onFilters: (next: FileFilters) => void;
  onOpen: (path: string) => void;
}) {
  const { t } = useTranslation(["rooms", "common"]);
  const scope: LibraryScope = workspaceId;
  const [graph, setGraph] = useState(false);
  const [layout, setLayout] = useFilesLayout();
  const documents = useDocuments(scope, query);
  const all = documents.data?.documents ?? [];
  const shown = filterDocuments(all, filters);
  const searching = query.trim() !== "";
  const paths = new Set(all.map((doc) => doc.path));
  const questions = (useFollowUps(workspaceId).data ?? noQuestions).filter(
    (one) => one.question !== null && paths.has(one.document.path),
  );
  const reading = all.filter((doc) => readingStages.has(doc.stage));
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <FilesBanner scope={scope} query={query} onQuery={onQuery} />
      <div className="mx-auto flex w-full max-w-[880px] flex-col gap-5 px-3 pb-10 md:px-8">
        <button
          type="button"
          className="chip self-start"
          aria-expanded={graph}
          onClick={() => setGraph(!graph)}
        >
          {t("library.knowledge.graph")}
        </button>
        {graph ? <KnowledgePanel workspaceId={workspaceId} /> : null}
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
          <AnswerCard documents={shown} query={query} onOpen={onOpen} />
        ) : (
          <AttentionCards
            questions={questions}
            reading={reading}
            onOpen={onOpen}
          />
        )}
        <div className="flex items-center justify-between gap-3">
          <span className="eyebrow">
            {searching || hasFilters(filters)
              ? t("library.files.results", { count: shown.length })
              : t("library.files.all", { count: shown.length })}
          </span>
          <LayoutSwitch layout={layout} onLayout={setLayout} />
        </div>
        {documents.data === undefined && !documents.error ? (
          <p className="t3 text-sm">{t("common:loading")}</p>
        ) : null}
        {documents.data !== undefined && shown.length === 0 ? (
          <p className="t2 text-sm">
            {searching
              ? t("library.files.noResults", { query: query.trim() })
              : hasFilters(filters)
                ? t("library.files.filters.empty")
                : t("library.files.empty")}
          </p>
        ) : null}
        {layout === "list" ? (
          <FileRows documents={shown} query={query} onOpen={onOpen} />
        ) : (
          <FileGrid scope={scope} documents={shown} onOpen={onOpen} />
        )}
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
  if (file !== undefined) {
    return (
      <FileSheet
        workspaceId={workspaceId}
        path={file}
        query={query}
        onBack={() => go(undefined)}
      />
    );
  }
  return (
    <FilesHome
      workspaceId={workspaceId}
      query={query}
      onQuery={setQuery}
      filters={filters}
      onFilters={setFilters}
      onOpen={go}
    />
  );
}
