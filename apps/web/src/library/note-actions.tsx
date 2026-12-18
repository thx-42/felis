import type { Note } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { ButtonMenu } from "../app-views/menu.tsx";
import { Button } from "../ui/button.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { LibraryHeaderPortal } from "./library-header.tsx";
import { NoteLinks } from "./note-links.tsx";
import type { LibraryScope } from "./queries.ts";

const editPath = "M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4";
const morePath = "M5 12h.01M12 12h.01M19 12h.01";

/** The open note's actions, beside the library tabs: links, edit, then ⋯. */
export function NoteHeaderActions({
  scope,
  note,
  onEdit,
  onRename,
  onDelete,
  onOpen,
  onCreate,
}: {
  scope: LibraryScope;
  note: Note;
  onEdit: () => void;
  onRename: () => void;
  onDelete: () => void;
  onOpen: (path: string) => void;
  onCreate: (target: string) => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <LibraryHeaderPortal>
      <NoteLinks
        scope={scope}
        note={note}
        onOpen={onOpen}
        onCreate={onCreate}
      />
      <Button
        variant="secondary"
        size="sm"
        className="gap-1.5"
        onClick={onEdit}
      >
        <LineIcon d={editPath} className="size-4" />
        {t("notes.edit")}
      </Button>
      <ButtonMenu
        label={t("notes.moreActions")}
        className="icon-btn max-md:size-[var(--touch)]"
        entries={[
          { label: t("notes.rename"), onSelect: onRename },
          { label: t("notes.delete"), danger: true, onSelect: onDelete },
        ]}
      >
        <LineIcon d={morePath} className="size-4" />
      </ButtonMenu>
    </LibraryHeaderPortal>
  );
}
