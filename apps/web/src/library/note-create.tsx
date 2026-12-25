import { useTranslation } from "react-i18next";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";

const small = "btn-sm";

/** Shown when a wikilink points at a note that does not exist yet. */
export function MissingNotePrompt({
  target,
  busy,
  error,
  onConfirm,
  onCancel,
}: {
  target: string;
  busy: boolean;
  error: unknown;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <div role="status" className="m-pan flex flex-col gap-2">
      <p>{t("notes.missingNote", { target })}</p>
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {errorText(error)}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button
          variant="accent"
          className={small}
          disabled={busy}
          onClick={onConfirm}
        >
          {t("notes.createIt")}
        </Button>
        <Button variant="ghost" className={small} onClick={onCancel}>
          {t("notes.cancel")}
        </Button>
      </div>
    </div>
  );
}
