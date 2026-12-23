import type { NoteSummary } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import { buildTree, type NoteTreeNode } from "./note-tree.ts";

function Branch({
  nodes,
  currentPath,
  onOpen,
}: {
  nodes: readonly NoteTreeNode[];
  currentPath: string | undefined;
  onOpen: (path: string) => void;
}) {
  return nodes.map((node) =>
    node.kind === "folder" ? (
      <details key={`folder:${node.path}`} open className="m-ntree">
        <summary className="m-cat">
          <Icon name="down" />
          <span className="inline-block first-letter:uppercase">
            {node.name}
          </span>
        </summary>
        <Branch
          nodes={node.children}
          currentPath={currentPath}
          onOpen={onOpen}
        />
      </details>
    ) : (
      <button
        key={`note:${node.path}`}
        type="button"
        aria-current={node.path === currentPath ? "page" : undefined}
        className={cn("m-nav", node.path === currentPath && "m-on")}
        onClick={() => onOpen(node.path)}
      >
        {node.title}
      </button>
    ),
  );
}

/** The other notes, in their folders, beside the open one. */
export function NoteTree({
  notes,
  currentPath,
  onOpen,
}: {
  notes: readonly NoteSummary[] | undefined;
  currentPath: string | undefined;
  onOpen: (path: string) => void;
}) {
  const { t, i18n } = useTranslation("rooms");
  return (
    <nav aria-label={t("notes.treeLabel")}>
      <Branch
        nodes={buildTree(notes ?? [], i18n.language)}
        currentPath={currentPath}
        onOpen={onOpen}
      />
    </nav>
  );
}
