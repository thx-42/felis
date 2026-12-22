import type { DocumentDetail } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import { type ChangeEvent, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import {
  useAddDocuments,
  useDocument,
  useDocuments,
} from "./document-queries.ts";
import { FileInfo } from "./file-info.tsx";
import { FileList } from "./file-list.tsx";
import { FilePreview } from "./file-preview.tsx";
import { IngestionControls } from "./ingestion-controls.tsx";
import type { LibraryScope } from "./queries.ts";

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
    <>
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
    </>
  );
}

/** The value once it has stopped changing for `delay` milliseconds. */
function useDebounced(value: string, delay: number): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return settled;
}

function FilesToolbar({
  scope,
  reading,
  hasDetail,
  infoOpen,
  onToggleInfo,
}: {
  scope: LibraryScope;
  reading: boolean;
  hasDetail: boolean;
  infoOpen: boolean;
  onToggleInfo: () => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <div className="flex flex-none flex-wrap items-center justify-end gap-2 border-b border-line px-4 py-2 @min-[1080px]:px-5">
      <IngestionControls scope={scope} reading={reading} />
      {hasDetail ? (
        <Button
          variant="secondary"
          className="@min-[1080px]:hidden"
          aria-expanded={infoOpen}
          onClick={onToggleInfo}
        >
          {t("library.files.details")}
        </Button>
      ) : null}
      <AddFilesButton scope={scope} />
    </div>
  );
}

function InfoColumn({
  scope,
  doc,
  query,
  open,
}: {
  scope: LibraryScope;
  doc: DocumentDetail;
  query: string;
  open: boolean;
}) {
  return (
    <div
      className={cn(
        "absolute inset-y-0 right-0 z-20 min-h-0 w-[min(380px,100%)] overflow-y-auto border-l border-line bg-bg shadow-soft",
        "@min-[1080px]:static @min-[1080px]:z-auto @min-[1080px]:w-auto @min-[1080px]:shadow-none",
        open ? "block" : "hidden @min-[1080px]:block",
      )}
    >
      <FileInfo key={doc.path} scope={scope} doc={doc} query={query} />
    </div>
  );
}

function DetailFallback({
  failed,
  error,
  activePath,
}: {
  failed: boolean;
  error: unknown;
  activePath: string | undefined;
}) {
  const { t } = useTranslation("common");
  return (
    <div className="flex min-h-[240px] min-w-0 items-center justify-center p-8 text-center @min-[600px]:col-span-2">
      <p
        role={failed ? "alert" : undefined}
        className={failed ? "text-sm text-danger" : "t2 text-sm"}
      >
        {failed ? errorText(error) : activePath ? t("loading") : null}
      </p>
    </div>
  );
}

function useFilesView(
  scope: LibraryScope,
  file: string | undefined,
  query: string,
) {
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
  return { documents, shown, searching, activePath, detail, empty };
}

/** The Files tab: list and search, preview, then summary, notes and read text. */
export function FilesTab({
  workspaceId,
  file,
}: {
  workspaceId: string;
  file: string | undefined;
}) {
  const { t } = useTranslation("rooms");
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [infoOpen, setInfoOpen] = useState(false);
  const debouncedQuery = useDebounced(query, 200);
  const scope: LibraryScope = workspaceId;
  const { documents, shown, searching, activePath, detail, empty } =
    useFilesView(scope, file, debouncedQuery);
  const open = (path: string) => {
    void navigate({
      to: "/w/$workspaceId/library",
      params: { workspaceId },
      search: { tab: "files", file: path },
    });
  };
  return (
    <div className="@container flex min-h-0 flex-1 flex-col">
      <FilesToolbar
        scope={scope}
        reading={shown.some((doc) => doc.status === "pending")}
        hasDetail={detail.data !== undefined}
        infoOpen={infoOpen}
        onToggleInfo={() => setInfoOpen((shown) => !shown)}
      />
      {empty ? (
        <div className="flex flex-1 items-center justify-center p-8 text-center">
          <p className="t2 max-w-md text-sm">{t("library.files.empty")}</p>
        </div>
      ) : (
        <div className="relative grid min-h-0 flex-1 grid-cols-1 overflow-y-auto @min-[600px]:grid-cols-[clamp(220px,28%,280px)_minmax(0,1fr)] @min-[600px]:overflow-hidden @min-[1080px]:grid-cols-[300px_minmax(0,1fr)_380px]">
          <div className="flex min-h-0 flex-col @min-[600px]:overflow-y-auto">
            <FileList
              documents={documents.data?.documents}
              error={documents.error}
              searching={searching}
              query={query}
              activePath={activePath}
              onQuery={setQuery}
              onOpen={open}
            />
          </div>
          {detail.data ? (
            <>
              <div className="min-h-0 @min-[600px]:overflow-y-auto">
                <FilePreview
                  key={detail.data.path}
                  scope={scope}
                  doc={detail.data}
                  query={query}
                />
              </div>
              <InfoColumn
                scope={scope}
                doc={detail.data}
                query={query}
                open={infoOpen}
              />
            </>
          ) : (
            <DetailFallback
              failed={detail.isError}
              error={detail.error}
              activePath={activePath}
            />
          )}
        </div>
      )}
    </div>
  );
}
