import type { DocumentSummary } from "@felis/shared";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import {
  ButtonMenu,
  type MenuEntry,
  RightClickMenu,
} from "../app-views/menu.tsx";
import { Icon } from "../kit/icon.tsx";
import type { Doomed } from "./delete-document-dialog.tsx";
import { titleOf } from "./file-filters.ts";

export type AskDelete = (doc: Doomed) => void;

/** A file's row or card with its ⋯ and its right click. */
export function FileActions({
  doc,
  onDelete,
  children,
}: {
  doc: DocumentSummary;
  onDelete: AskDelete;
  children: ReactElement;
}) {
  const { t } = useTranslation("rooms");
  const title = titleOf(doc);
  const entries: MenuEntry[] = [
    {
      label: t("library.files.trash.deleteMenu"),
      danger: true,
      onSelect: () => onDelete({ path: doc.path, title }),
    },
  ];
  return (
    <RightClickMenu entries={entries}>
      <div className="m-filed">
        {children}
        <ButtonMenu
          label={t("library.files.trash.actions", { title })}
          entries={entries}
          className="m-ig"
        >
          <Icon name="dots" />
        </ButtonMenu>
      </div>
    </RightClickMenu>
  );
}
