import { useNavigate } from "@tanstack/react-router";
import { type ChangeEvent, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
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

/** The Files tab: list and search, preview, then summary, notes and read text. */
export function FilesTab({
  workspaceId,
  file,
}: {
  workspaceId: string;
  file: string | undefined;
}) {
  const { t } = useTranslation(["rooms", "common"]);
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebounced(query, 200);
  const scope: LibraryScope = workspaceId;
  const documents = useDocuments(scope, debouncedQuery);
  const shown = documents.data?.documents ?? [];
  // The search the shown files answer, not the one still being typed.
  const searching = debouncedQuery.trim() !== "";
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
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-none items-center justify-end gap-2 border-b border-line px-4 py-2 md:px-5">
        <IngestionControls
          scope={scope}
          reading={shown.some((doc) => doc.status === "pending")}
        />
        <AddFilesButton scope={scope} />
      </div>
      {empty ? (
        <div className="flex flex-1 items-center justify-center p-8 text-center">
          <p className="t2 max-w-md text-sm">{t("library.files.empty")}</p>
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto md:grid-cols-[320px_minmax(0,1fr)_400px] md:overflow-hidden">
          <div className="flex min-h-0 flex-col md:overflow-y-auto">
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
            <div className="flex min-h-[240px] min-w-0 items-center justify-center p-8 text-center md:col-span-2">
              <p
                role={detail.isError ? "alert" : undefined}
                className={
                  detail.isError ? "text-sm text-danger" : "t2 text-sm"
                }
              >
                {detail.isError
                  ? errorText(detail.error)
                  : activePath
                    ? t("common:loading")
                    : null}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
