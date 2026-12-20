import type { LibrarySearchHit, NoteSummary } from "@felis/shared";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { NewNoteDialog } from "./new-note-dialog.tsx";
import { noteFolders } from "./note-path.ts";
import { buildTree, type NoteTreeNode } from "./note-tree.ts";

const chevron = (
  <svg
    width="13"
    height="13"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M6 9l6 6 6-6" />
  </svg>
);

function TreeList({
  nodes,
  currentPath,
  onOpen,
}: {
  nodes: readonly NoteTreeNode[];
  currentPath: string | undefined;
  onOpen: (path: string) => void;
}) {
  return (
    <ul className="flex flex-col gap-px pl-2 text-sm">
      {nodes.map((node) =>
        node.kind === "folder" ? (
          <li key={`folder:${node.path}`}>
            <details open>
              <summary className="row min-h-8 max-md:min-h-11 cursor-pointer gap-2 px-2 py-1 font-medium text-[13.5px]">
                <span className="t3 inline-flex">{chevron}</span>
                <span className="truncate">{node.name}</span>
                <span className="num ml-auto text-xs text-ink-3">
                  {node.children.length}
                </span>
              </summary>
              <TreeList
                nodes={node.children}
                currentPath={currentPath}
                onOpen={onOpen}
              />
            </details>
          </li>
        ) : (
          <li key={`note:${node.path}`}>
            <button
              type="button"
              aria-current={node.path === currentPath ? "page" : undefined}
              className={cn(
                "row min-h-8 w-full gap-2 px-2 py-1 text-left text-[13.5px]",
                node.path === currentPath && "on",
              )}
              onClick={() => onOpen(node.path)}
            >
              {node.title}
            </button>
          </li>
        ),
      )}
    </ul>
  );
}

function SearchHits({
  hits,
  onOpen,
}: {
  hits: readonly LibrarySearchHit[] | undefined;
  onOpen: (path: string) => void;
}) {
  const { t } = useTranslation(["rooms", "common"]);
  if (hits === undefined) {
    return <p className="t3 text-xs">{t("common:loading")}</p>;
  }
  if (hits.length === 0) {
    return <p className="t3 text-xs">{t("notes.searchEmpty")}</p>;
  }
  return (
    <ul className="flex flex-col gap-1">
      {hits.map((hit) => (
        <li key={hit.path}>
          <button
            type="button"
            className="row block w-full px-2.5 py-2 text-left"
            onClick={() => onOpen(hit.path)}
          >
            <span className="block text-[13.5px] font-medium">{hit.title}</span>
            <span className="t3 line-clamp-2 text-xs">{hit.snippet}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The left column: the notes tree, or the search results while searching. */
export function NoteShelf({
  notes,
  hits,
  searching,
  currentPath,
  createBusy,
  createError,
  search,
  onOpen,
  onCreate,
}: {
  notes: readonly NoteSummary[] | undefined;
  hits: readonly LibrarySearchHit[] | undefined;
  searching: boolean;
  currentPath: string | undefined;
  createBusy: boolean;
  createError: unknown;
  search: ReactNode;
  onOpen: (path: string) => void;
  onCreate: (path: string) => Promise<boolean>;
}) {
  const { t, i18n } = useTranslation(["rooms", "common"]);
  const [creating, setCreating] = useState(false);
  const tree = buildTree(notes ?? [], i18n.language);
  const create = async (path: string) => {
    const done = await onCreate(path);
    if (done) setCreating(false);
    return done;
  };
  return (
    <aside className="flex max-h-[45vh] w-full flex-none flex-col gap-3 overflow-y-auto border-b border-line bg-(--sidebar) px-3 py-4 md:max-h-none md:w-[248px] md:border-r md:border-b-0">
      <div className="flex w-full gap-1.5">
        {search}
        <button
          type="button"
          className="icon-btn size-[34px] flex-none border border-line-2"
          aria-label={t("notes.new")}
          title={t("notes.new")}
          onClick={() => setCreating(true)}
        >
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
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>
      </div>
      {creating ? (
        <NewNoteDialog
          folders={noteFolders((notes ?? []).map((entry) => entry.path))}
          busy={createBusy}
          error={createError}
          onCreate={(path) => void create(path)}
          onClose={() => setCreating(false)}
        />
      ) : null}
      <nav aria-label={t("notes.treeLabel")} className="flex flex-col gap-px">
        {searching ? (
          <SearchHits hits={hits} onOpen={onOpen} />
        ) : notes === undefined ? (
          <p className="t3 text-xs">{t("common:loading")}</p>
        ) : tree.length === 0 ? (
          <p className="t3 text-xs">{t("notes.treeEmpty")}</p>
        ) : (
          <TreeList nodes={tree} currentPath={currentPath} onOpen={onOpen} />
        )}
      </nav>
    </aside>
  );
}
