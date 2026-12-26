import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { useTrashActions } from "./document-trash-queries.ts";
import type { LibraryScope } from "./queries.ts";

/** How long « Annuler » stays at hand; the trash keeps the file anyway. */
const shownFor = 10_000;

export function RemovedNotice({
  scope,
  trashId,
  onDone,
}: {
  scope: LibraryScope;
  trashId: string;
  onDone: () => void;
}) {
  const { t } = useTranslation("rooms");
  const { restore } = useTrashActions(scope);
  const failed = restore.error;
  useEffect(() => {
    if (failed) return;
    const timer = window.setTimeout(onDone, shownFor);
    return () => window.clearTimeout(timer);
  }, [failed, onDone]);
  return (
    <div
      role="status"
      className="pop fixed bottom-20 left-1/2 z-30 flex w-max! max-w-[calc(100vw-1.5rem)] -translate-x-1/2 items-center gap-3 px-4 py-2 text-sm md:bottom-6"
    >
      <span>{failed ? errorText(failed) : t("library.files.trash.moved")}</span>
      <Button
        variant="secondary"
        size="sm"
        disabled={restore.isPending}
        onClick={() => restore.mutate(trashId, { onSuccess: onDone })}
      >
        {t("library.files.trash.undo")}
      </Button>
    </div>
  );
}
