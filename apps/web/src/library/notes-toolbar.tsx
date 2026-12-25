import { useTranslation } from "react-i18next";
import { Segmented } from "../kit/controls.tsx";
import { Button } from "../ui/button.tsx";

export type NotesView = "list" | "map";

/** Liste or Carte, and the door to the trash. */
export function NotesToolbar({
  view,
  onView,
  onTrash,
}: {
  view: NotesView;
  onView: (view: NotesView) => void;
  onTrash: () => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <div className="m-flx mb-[13px]">
      <Segmented
        label={t("notes.views.label")}
        value={view}
        options={[
          { id: "list", label: t("notes.views.list") },
          { id: "map", label: t("notes.views.map") },
        ]}
        onChange={onView}
      />
      <span className="m-gr" />
      <Button variant="secondary" size="sm" onClick={onTrash}>
        {t("notes.trash.button")}
      </Button>
    </div>
  );
}
