import type { Note } from "@felis/shared";
import * as Popover from "@radix-ui/react-popover";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { LinkGraph } from "./link-graph.tsx";
import { type LibraryScope, useNoteGraph } from "./queries.ts";

const linkPath =
  "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1";

/** How many distinct notes the open note points to or is pointed at by. */
export function noteLinkCount(note: Note): number {
  const known = new Set<string>();
  for (const link of note.links) {
    if (link.path === note.path) continue;
    known.add(link.path === null ? link.target : `note:${link.path}`);
  }
  for (const backlink of note.backlinks) {
    if (backlink.path !== note.path) known.add(`note:${backlink.path}`);
  }
  return known.size;
}

/** Backlinks and the link graph, folded into a « N liens » popover. */
export function NoteLinks({
  scope,
  note,
  onOpen,
  onCreate,
}: {
  scope: LibraryScope;
  note: Note;
  onOpen: (path: string) => void;
  onCreate: (target: string) => void;
}) {
  const { t } = useTranslation(["rooms", "common"]);
  const [open, setOpen] = useState(false);
  const graph = useNoteGraph(scope, note.path);
  const count = noteLinkCount(note);
  const workspaceId =
    typeof scope === "string"
      ? scope
      : scope.kind === "workspace"
        ? scope.id
        : undefined;
  const openNote = (path: string) => {
    setOpen(false);
    onOpen(path);
  };
  const createNote = (target: string) => {
    setOpen(false);
    onCreate(target);
  };
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="gap-1.5"
          title={t("notes.links", { count })}
        >
          <LineIcon d={linkPath} className="size-4" />
          {t("notes.links", { count })}
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          className="pop z-40 flex max-h-[min(70dvh,520px)] w-[min(320px,calc(100vw-1rem))] flex-col gap-4 overflow-y-auto p-4 text-ink"
        >
          <section>
            <h2 className="eyebrow pb-2">{t("notes.backlinks")}</h2>
            {note.backlinks.length === 0 ? (
              <p className="t3 text-xs">{t("notes.noBacklinks")}</p>
            ) : (
              <ul className="flex flex-col gap-px text-sm">
                {note.backlinks.map((backlink) => (
                  <li key={backlink.path}>
                    <button
                      type="button"
                      className="row w-full px-2.5 py-2 text-left text-[13.5px] font-medium"
                      onClick={() => openNote(backlink.path)}
                    >
                      {backlink.title}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section>
            <h2 className="eyebrow pb-2">{t("notes.graph")}</h2>
            {graph.data === undefined ? (
              <p className="t3 text-xs">
                {graph.isError ? errorText(graph.error) : t("common:loading")}
              </p>
            ) : (
              <LinkGraph
                graph={graph.data}
                currentPath={note.path}
                workspaceId={workspaceId}
                onOpen={openNote}
                onCreate={createNote}
              />
            )}
          </section>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
