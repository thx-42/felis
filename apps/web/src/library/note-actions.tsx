import { useTranslation } from "react-i18next";
import { ButtonMenu } from "../app-views/menu.tsx";
import { Icon } from "../kit/icon.tsx";
import { Button } from "../ui/button.tsx";

/** The open note's actions, beside its title: edit, then the rest. */
export function NoteHeaderActions({
  onEdit,
  onRename,
  onDelete,
}: {
  onEdit: () => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <>
      <Button variant="secondary" size="sm" onClick={onEdit}>
        {t("notes.edit")}
      </Button>
      <ButtonMenu
        label={t("notes.moreActions")}
        className="m-ig"
        entries={[
          { label: t("notes.rename"), onSelect: onRename },
          { label: t("notes.delete"), danger: true, onSelect: onDelete },
        ]}
      >
        <Icon name="dots" />
      </ButtonMenu>
    </>
  );
}
